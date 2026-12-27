#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod logging;

use logging::DiagnosticLog;
use serde::Deserialize;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

struct Sidecar {
    child: Mutex<Option<Child>>,
    #[cfg(windows)]
    job: isize,
}

#[cfg(windows)]
impl Drop for Sidecar {
    fn drop(&mut self) {
        if !self.job.eq(&0) {
            unsafe {
                windows_sys::Win32::Foundation::CloseHandle(self.job as *mut _);
            }
            self.job = 0;
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReadyMessage {
    r#type: String,
    session_id: String,
    url: String,
}

const TRAY_ID: &str = "envalign";
const BUILD: &str = "安全修正10";

/// 点 × 或“完全关闭”时先问网页：网页知道有没有还原、要不要留在后台。
/// 网页 5 秒没有回应就直接关，免得卡死了关不掉。
#[derive(Default)]
struct CloseGate {
    asked: AtomicU64,
    answered: AtomicU64,
}

/// 网页改窗口标题来回话，只认下面几句，别的标题一概不理。
/// 前四句回答“能不能关”，Show 是要用户看一眼，后三句报告现在开没开。
#[derive(Debug, PartialEq)]
enum PageReply {
    Received,
    Stay,
    Hide,
    Quit,
    Show,
    On,
    Off,
    Busy,
    Form,
    FormClose,
}

fn page_reply(title: &str) -> Option<PageReply> {
    let mut parts = title.strip_prefix("EnvAlign:")?.split(':');
    let reply = match parts.next()? {
        "received" => PageReply::Received,
        "stay" => PageReply::Stay,
        "hide" => PageReply::Hide,
        "quit" => PageReply::Quit,
        "show" => PageReply::Show,
        "on" => PageReply::On,
        "off" => PageReply::Off,
        "busy" => PageReply::Busy,
        "form" => PageReply::Form,
        "formclose" => PageReply::FormClose,
        _ => return None,
    };
    parts.next()?.parse::<u64>().ok()?;
    parts.next().is_none().then_some(reply)
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_visible(false);
    }
    log(app, "INFO", "window shown");
}

/// 右键菜单最上面那一行，只看不能点。
struct StateLine(MenuItem<tauri::Wry>);

/// 现在开没开。图标要用时才建，先把文字记在这里。
struct LastState(Mutex<String>);

const FORM_WINDOW: &str = "form";

/// 反馈表单的独立小窗口：能拖到桌面任何位置。开不成时网页自己会留在原处接着写。
/// 在网页的回调里直接建窗口会卡死，要放到另一个线程。
fn open_form_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(FORM_WINDOW) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let opening = app.state::<Opening>();
        let built = form_address(&opening.address)
            .and_then(|url| url.parse().map_err(|_| "bad address".to_string()))
            .and_then(|url| {
                WebviewWindowBuilder::new(&app, FORM_WINDOW, WebviewUrl::External(url))
                    .data_directory(opening.profile.clone())
                    .title("遇到问题？有想法？")
                    .inner_size(820.0, 780.0)
                    .min_inner_size(520.0, 420.0)
                    .initialization_script("window.envalignShell = 2;")
                    .on_document_title_changed(|window, title| {
                        if page_reply(&title) == Some(PageReply::FormClose) {
                            handle_page_reply(window.app_handle(), &title);
                        }
                    })
                    .build()
                    .map_err(|error| error.to_string())
            });
        match built {
            Ok(_) => log(&app, "INFO", "feedback window opened"),
            Err(error) => log(&app, "ERROR", &format!("feedback window failed: {error}")),
        }
    });
}

/// 登录网址去掉一次性口令，换成只显示表单的网址。
fn form_address(address: &str) -> Result<String, String> {
    let host = address.strip_prefix("http://").and_then(|rest| rest.split(['/', '?']).next()).filter(|host| !host.is_empty());
    host.map(|host| format!("http://{host}/?form=1")).ok_or_else(|| "bad address".into())
}

fn show_state(app: &AppHandle, state: &str) {
    if let Some(last) = app.try_state::<LastState>() {
        if let Ok(mut last) = last.0.lock() {
            *last = state.to_string();
        }
    }
    if let Some(line) = app.try_state::<StateLine>() {
        let _ = line.0.set_text(format!("现在：{state}"));
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(format!("环境特征对齐器：{state}")));
    }
}

/// 图标菜单里的“启动”“还原”：交给网页去做，和点界面上的按钮走同一条路。
fn ask_page_to_run(app: &AppHandle, action: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!("window.envalignTray?.('{action}')"));
    }
}

/// 浏览器数据文件夹最多备几份。里面只有网页缓存，没有用户的设置、模板和备份。
const PROFILES: usize = 5;

/// 第 0 份是原来的位置，后面几份只在前面的被占住时才用。
fn profile_directory(root: &std::path::Path, index: usize) -> PathBuf {
    if index == 0 {
        root.to_path_buf()
    } else {
        root.join(format!("webview-{}", index + 1))
    }
}

/// 从第 first 份开始，挑第一份没被占住的。全被占住就用最后一份。
fn choose_profile(first: usize, busy: impl Fn(usize) -> bool) -> usize {
    (first.min(PROFILES - 1)..PROFILES)
        .find(|index| !busy(*index))
        .unwrap_or(PROFILES - 1)
}

/// WebView2 用着数据文件夹时会一直占着里面的 lockfile，用完就删掉。
/// 文件不在，或者能打开写入，就是没人用。
fn profile_busy(directory: &std::path::Path) -> bool {
    match std::fs::OpenOptions::new()
        .write(true)
        .open(directory.join("EBWebView").join("lockfile"))
    {
        Ok(_) => false,
        Err(error) => error.kind() != std::io::ErrorKind::NotFound,
    }
}

const RELAUNCH: &str = "--relaunch";

/// 自动重开时带的参数：第几次重开、上一个进程的编号。
fn relaunch_request(mut arguments: impl Iterator<Item = String>) -> Option<(usize, u32)> {
    arguments.find(|argument| argument == RELAUNCH)?;
    let attempt = arguments.next()?.parse().ok().filter(|attempt| *attempt > 0)?;
    Some((attempt, arguments.next()?.parse().ok()?))
}

/// 换一份干净的浏览器数据，把软件重新打开。成功后本进程直接结束。
fn relaunch(attempt: usize) -> std::io::Result<()> {
    Command::new(std::env::current_exe()?)
        .args([RELAUNCH, &attempt.to_string(), &std::process::id().to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_BREAKAWAY_FROM_JOB)
        .spawn()
        .map(|_| ())
}

/// 等上一个进程结束，免得被当成重复打开。
#[cfg(windows)]
fn wait_for_exit(pid: u32) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, WaitForSingleObject};
    const SYNCHRONIZE: u32 = 0x0010_0000;
    unsafe {
        let process = OpenProcess(SYNCHRONIZE, 0, pid);
        if !process.is_null() {
            WaitForSingleObject(process, 10_000);
            CloseHandle(process);
        }
    }
}

#[cfg(not(windows))]
fn wait_for_exit(_: u32) {}

fn log(app: &AppHandle, level: &str, message: &str) {
    if let Some(log) = app.try_state::<DiagnosticLog>() {
        log.record(level, message);
    }
}

/// 盯着一步操作，到时间还没做完就交给 stuck 处理，不留下看不见、关不掉的进程。
fn watch_step(
    app: &AppHandle,
    step: &'static str,
    seconds: u64,
    stuck: impl FnOnce(&AppHandle, &AtomicBool) + Send + 'static,
) -> Arc<AtomicBool> {
    let done = Arc::new(AtomicBool::new(false));
    let (app, finished) = (app.clone(), done.clone());
    std::thread::spawn(move || {
        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(seconds) {
            if finished.load(Ordering::SeqCst) {
                return;
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        log(&app, "ERROR", &format!("step stuck: {step}"));
        stuck(&app, &finished);
    });
    done
}

/// 打开软件做到哪一步了：1 后台好了，2 窗口建好了，3 页面显示出来了。
static STAGE: AtomicUsize = AtomicUsize::new(0);
const STAGES: usize = 3;

fn stage_text(stage: usize) -> &'static str {
    match stage {
        0 => "正在做：启动后台",
        1 => "后台已经启动。正在做：打开窗口",
        2 => "窗口已经打开。正在做：显示页面",
        _ => "页面已经显示出来",
    }
}

/// 后台的地址和这次用的浏览器数据文件夹，扫描时要用。
struct Opening {
    address: String,
    profile: PathBuf,
}

/// 扫描查到的原因。
#[derive(Debug, Clone, PartialEq)]
enum Cause {
    /// 缺 WebView2
    NoWebview,
    /// 重开也解决不了，要用户动手；里面是原因和办法
    NeedsUser(String),
    /// 旧进程占着浏览器数据
    ProfileBusy,
    /// 浏览器数据文件夹写不进去
    ProfileLocked,
    /// 后台没有回应
    NoBackend,
    Unknown,
}

impl Cause {
    /// 换干净数据重开一次，有没有可能好
    fn relaunch_may_help(&self) -> bool {
        !matches!(self, Cause::NoWebview | Cause::NeedsUser(_))
    }
    fn text(&self) -> String {
        match self {
            Cause::NoWebview => format!("{NO_WEBVIEW}，这是显示窗口要用的微软组件。怎么办：到微软官网下载“WebView2 运行时”装上，再打开软件。"),
            Cause::NeedsUser(text) => text.clone(),
            Cause::ProfileBusy => "旧的窗口进程还占着窗口数据。".into(),
            Cause::ProfileLocked => "窗口数据的文件夹写不进去。".into(),
            Cause::NoBackend => "软件的后台没有回应。".into(),
            Cause::Unknown => "自动查了一遍，没查出来。".into(),
        }
    }
}

/// 按“最能说明问题的在前”挑原因。
fn pick_cause(webview: bool, busy: bool, writable: bool, backend: bool, user: Option<String>) -> Cause {
    if !webview {
        Cause::NoWebview
    } else if let Some(text) = user {
        Cause::NeedsUser(text)
    } else if busy {
        Cause::ProfileBusy
    } else if !writable {
        Cause::ProfileLocked
    } else if !backend {
        Cause::NoBackend
    } else {
        Cause::Unknown
    }
}

fn folder_writable(directory: &std::path::Path) -> bool {
    let probe = directory.join(format!("envalign-{}.tmp", std::process::id()));
    let written = std::fs::create_dir_all(directory).and_then(|_| std::fs::write(&probe, b"x")).is_ok();
    let _ = std::fs::remove_file(probe);
    written
}

fn backend_answers(url: &str) -> bool {
    url.strip_prefix("http://")
        .and_then(|rest| rest.split('/').next())
        .and_then(|host| host.parse().ok())
        .is_some_and(|address| std::net::TcpStream::connect_timeout(&address, Duration::from_secs(2)).is_ok())
}

/// 让命令行查软件文件、数据文件夹和磁盘空间；最多等 8 秒，查不成就当没查到。
fn scan_files() -> Option<String> {
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        let output = installed_command(&["scan", "--json", "--quick"])
            .and_then(|mut command| command.stdout(Stdio::piped()).output().map_err(|error| error.to_string()));
        let _ = sender.send(output);
    });
    let output = receiver.recv_timeout(Duration::from_secs(8)).ok()?.ok()?;
    problems_in(&output.stdout)
}

fn problems_in(output: &[u8]) -> Option<String> {
    let value: serde_json::Value = serde_json::from_slice(output).ok()?;
    let lines: Vec<String> = value["problems"]
        .as_array()?
        .iter()
        .filter_map(|problem| Some(format!("{}。怎么办：{}。", problem["cause"].as_str()?, problem["fix"].as_str()?)))
        .collect();
    (!lines.is_empty()).then(|| lines.join("\n"))
}

/// 窗口打不开时查原因。只查不改，结果记进日志。
fn scan(app: &AppHandle) -> Cause {
    let user = scan_files();
    let opening = app.try_state::<Opening>();
    let cause = pick_cause(
        tauri::webview_version().is_ok(),
        // 窗口建好以后，占着数据的就是自己
        STAGE.load(Ordering::SeqCst) < 2 && opening.as_ref().is_some_and(|opening| profile_busy(&opening.profile)),
        opening.as_ref().is_none_or(|opening| folder_writable(&opening.profile)),
        opening.as_ref().is_none_or(|opening| backend_answers(&opening.address)),
        user,
    );
    log(app, "WARN", &format!("scan: {cause:?}; {}", stage_text(STAGE.load(Ordering::SeqCst))));
    cause
}

/// 窗口迟迟没出来：问要不要修，没选就自动修。返回假：窗口自己出来了，什么都不用做。
fn needs_repair(app: &AppHandle, cause: &Cause, finished: &AtomicBool) -> bool {
    loop {
        let body = format!(
            "查到的原因：{}\n\n{REPAIR_AFTER} 秒内没选，就自动修复。\n\n马上修复：换一份干净的窗口数据，再打开一次。模板和电脑设置都不会变。\n再等等：再等 20 秒。\n\n窗口一出来，这个提示会自己收起。",
            cause.text()
        );
        let choice = problem_dialog(
            "窗口还没打开",
            &body,
            &[(REPAIR, "马上修复"), (WAIT, "再等等")],
            Some(finished),
            Some((REPAIR_AFTER, REPAIR)),
        );
        if choice == WAIT {
            log(app, "INFO", "the user chose to wait");
            let started = Instant::now();
            while !finished.load(Ordering::SeqCst) && started.elapsed() < Duration::from_secs(20) {
                std::thread::sleep(Duration::from_millis(200));
            }
        }
        if finished.load(Ordering::SeqCst) {
            log(app, "INFO", "window opened late; nothing to repair");
            return false;
        }
        if choice != WAIT {
            return true;
        }
    }
}

/// 窗口打不开：第一次先换一份干净的浏览器数据自动重开；再不行才给别的办法。
fn window_unavailable(app: &AppHandle, attempt: usize, cause: &Cause, detail: &str, finished: &AtomicBool) {
    if attempt == 0 && cause.relaunch_may_help() {
        match relaunch(1) {
            Ok(()) => {
                log(app, "WARN", "relaunching with a clean browser profile");
                terminate_now();
            }
            Err(error) => log(app, "ERROR", &format!("relaunch failed: {error}")),
        }
    }
    let tried = if attempt > 0 { "已经自动修过一次，还是不行。" } else { "" };
    let restart = if cause.relaunch_may_help() { "\n也可以重启电脑再打开，能清掉没退干净的旧进程。" } else { "" };
    let reason = format!("{tried}查到的原因：{}{detail}{restart}", cause.text());
    let mut note = String::new();
    loop {
        let body = format!(
            "{note}{reason}\n\n用浏览器打开：功能和窗口里一样，启动、还原都能用。\n导出诊断包：存到桌面，不会上传，方便你反馈问题。\n关掉软件：电脑设置保持现在的样子，不会变。"
        );
        match problem_dialog(
            "软件窗口打不开",
            &body,
            &[(BROWSER, "用浏览器打开"), (DIAGNOSE, "导出诊断包"), (CLOSE, "关掉软件")],
            Some(finished),
            None,
        ) {
            // 登录网址只能用一次，另开一个后台，保证浏览器拿到的是没用过的
            BROWSER => match spawn_sidecar().and_then(|(_, ready)| open_in_browser(&ready.url)) {
                Ok(()) => {
                    log(app, "INFO", "page opened in the default browser");
                    problem_dialog(
                        "已经在浏览器里打开",
                        "请在浏览器里操作，用的时候别关这个小窗口。\n\n用完了，等启动或还原做完，再点“用完了，关掉软件”。",
                        &[(CLOSE, "用完了，关掉软件")],
                        None,
                        None,
                    );
                    log(app, "INFO", "browser session closed by the user");
                    terminate_now();
                }
                Err(error) => {
                    log(app, "ERROR", &format!("browser did not open: {error}"));
                    note = "浏览器没能打开，请试试另外两个。\n\n".into();
                }
            },
            DIAGNOSE => {
                note = match export_diagnostics() {
                    Ok(()) => "诊断包已经存好，放它的文件夹也打开了。\n\n".into(),
                    Err(error) => {
                        log(app, "ERROR", &format!("diagnostic export failed: {error}"));
                        format!("诊断包没有存成：{error}\n\n")
                    }
                };
            }
            FINISHED => {
                log(app, "INFO", "window opened late; dialog dismissed");
                return;
            }
            _ => {
                log(app, "INFO", "closed by the user; window never opened");
                terminate_now();
            }
        }
    }
}

const NO_WEBVIEW: &str = "电脑里没有找到 WebView2";
const FINISHED: i32 = 0;
const BROWSER: i32 = 101;
const DIAGNOSE: i32 = 102;
const CLOSE: i32 = 103;
const REPAIR: i32 = 104;
const WAIT: i32 = 105;
/// 问要不要修复时，多少秒没选就自动修
const REPAIR_AFTER: u32 = 10;
const NO_WINDOW: u32 = 0x0800_0000;
const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;

/// 用默认浏览器打开。通过普通权限的 explorer.exe 去开，别把本程序的管理员
/// token 传给浏览器（rundll32 会继承）；也要脱离进程组，否则关软件时可能带走浏览器。
fn open_in_browser(url: &str) -> Result<(), String> {
    let run = |flags: u32| {
        Command::new("explorer.exe")
            .arg(url)
            .creation_flags(flags)
            .status()
    };
    run(CREATE_BREAKAWAY_FROM_JOB)
        .or_else(|_| run(0))
        .map_err(|error| error.to_string())
        .and_then(|status| status.success().then_some(()).ok_or_else(|| status.to_string()))
}

/// 软件自带的命令行，不弹黑窗口。
fn installed_command(arguments: &[&str]) -> Result<Command, String> {
    let executable = std::env::current_exe().map_err(|error| error.to_string())?;
    let root = executable.parent().ok_or("no install directory")?;
    let mut command = Command::new(root.join("runtime").join("node.exe"));
    command
        .arg(root.join("core").join("index.js"))
        .args(arguments)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(NO_WINDOW);
    Ok(command)
}

/// 不经过界面，直接让命令行把诊断包存到桌面。
fn export_diagnostics() -> Result<(), String> {
    let status = installed_command(&["diagnose", "--yes"])?
        .status()
        .map_err(|error| error.to_string())?;
    status.success().then_some(()).ok_or_else(|| status.to_string())
}

/// 建右下角图标。启动时不建，第一次留在后台时才建，免得它出问题连累窗口。
fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let state = app
        .try_state::<LastState>()
        .and_then(|last| last.0.lock().ok().map(|text| text.clone()))
        .unwrap_or_else(|| "正在查".into());
    let state_line = MenuItem::with_id(app, "state", format!("现在：{state}"), false, None::<&str>)?;
    let start = MenuItem::with_id(app, "start", "启动（用默认模板）", true, None::<&str>)?;
    let restore = MenuItem::with_id(app, "restore", "还原日常配置", true, None::<&str>)?;
    let check = MenuItem::with_id(app, "check", "重新检测", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "打开窗口", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "完全关闭", true, None::<&str>)?;
    let line = || PredefinedMenuItem::separator(app);
    let menu = Menu::with_items(
        app,
        &[&state_line, &line()?, &start, &restore, &check, &line()?, &open, &quit],
    )?;
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(format!("环境特征对齐器：{state}"))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_window(app),
            "start" | "restore" | "check" => ask_page_to_run(app, event.id().as_ref()),
            "quit" => {
                show_window(app);
                ask_page_to_close(app, true);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    app.manage(StateLine(state_line));
    Ok(())
}

/// 先放好图标再藏窗口；图标放不出来就只缩到任务栏，免得找不回来。
/// 网页回话时还在 WebView2 的回调里，换到下一轮消息再做，避免互相等。
fn hide_window(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let target = app.clone();
        let _ = app.run_on_main_thread(move || hide_window_now(&target));
    });
}

fn hide_window_now(app: &AppHandle) {
    let done = watch_step(app, "create tray icon", 15, |app, finished| {
        let choice = problem_dialog(
            "右下角图标没有建好",
            "窗口可能点不动了。\n\n如果正在启动或还原，请等一分钟，让它做完，再点“关掉软件”。电脑设置不会因为关掉而改变。\n\n再打开以后，把右上角的开关点成“点 × 直接关闭”，软件就不会再建这个图标，不会再碰到这个问题。",
            &[(CLOSE, "关掉软件")],
            Some(finished),
            None,
        );
        if choice != FINISHED {
            log(app, "INFO", "closed by the user; tray icon never appeared");
            terminate_now();
        }
    });
    let shown = match app.tray_by_id(TRAY_ID) {
        Some(tray) => tray.set_visible(true).map_err(|error| error.to_string()),
        None => create_tray(app).map_err(|error| error.to_string()),
    };
    done.store(true, Ordering::SeqCst);
    if let Some(window) = app.get_webview_window("main") {
        if shown.is_ok() {
            let _ = window.hide();
        } else if !window.is_minimized().unwrap_or(false) {
            let _ = window.minimize();
        }
    }
    match shown {
        Ok(()) => log(app, "INFO", "window hidden; tray icon shown"),
        Err(error) => log(app, "ERROR", &format!("tray icon failed, window minimized instead: {error}")),
    }
}

/// quit 为真：用户点了“完全关闭”，不再考虑留在后台。
fn ask_page_to_close(app: &AppHandle, quit: bool) {
    let gate = app.state::<CloseGate>();
    let ticket = gate.asked.fetch_add(1, Ordering::SeqCst) + 1;
    let sent = app.get_webview_window("main").is_some_and(|window| {
        window
            .eval(format!(
                "window.envalignClose ? window.envalignClose({quit}) : (document.title = 'EnvAlign:quit:0')"
            ))
            .is_ok()
    });
    if !sent {
        app.exit(0);
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        if app.state::<CloseGate>().answered.load(Ordering::SeqCst) < ticket {
            app.exit(0);
        }
    });
}

fn handle_page_reply(app: &AppHandle, title: &str) {
    let Some(reply) = page_reply(title) else {
        return;
    };
    match reply {
        PageReply::Show => return show_window(app),
        PageReply::On => return show_state(app, "已开启"),
        PageReply::Off => return show_state(app, "没有开启"),
        PageReply::Busy => return show_state(app, "正在启动或还原"),
        PageReply::Form => return open_form_window(app),
        PageReply::FormClose => {
            if let Some(window) = app.get_webview_window(FORM_WINDOW) {
                let _ = window.destroy();
            }
            return;
        }
        _ => {}
    }
    let gate = app.state::<CloseGate>();
    gate.answered
        .store(gate.asked.load(Ordering::SeqCst), Ordering::SeqCst);
    match reply {
        PageReply::Hide => hide_window(app),
        PageReply::Quit => app.exit(0),
        _ => {}
    }
}

fn configured_path(variable: &str, fallback: PathBuf) -> PathBuf {
    std::env::var_os(variable)
        .map(PathBuf::from)
        .unwrap_or(fallback)
}

/// issue #53：可执行/脚本组件路径的解析。release 构建对环境变量覆盖 fail-closed
/// （拒绝并把桌面壳留在安装目录内），debug 构建保留覆盖以支持仓库开发布局。
fn decide_install_path(
    env_value: Option<std::ffi::OsString>,
    allow_override: bool,
    variable: &str,
    fallback: PathBuf,
) -> Result<PathBuf, String> {
    match env_value {
        Some(_) if !allow_override => Err(format!(
            "{variable} override is not allowed in release builds; the desktop shell only \
             runs components inside its install directory"
        )),
        Some(value) => Ok(PathBuf::from(value)),
        None => Ok(fallback),
    }
}

fn resolve_component_path(variable: &str, fallback: PathBuf) -> Result<PathBuf, String> {
    decide_install_path(
        std::env::var_os(variable),
        cfg!(debug_assertions),
        variable,
        fallback,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_builds_reject_env_overrides_for_exec_paths() {
        let error = decide_install_path(
            Some(std::ffi::OsString::from("C:\\evil\\node.exe")),
            false,
            "CC_FIX_NODE_EXE",
            PathBuf::from("C:\\Program Files\\EnvAlign\\runtime\\node.exe"),
        )
        .unwrap_err();
        assert!(error.contains("CC_FIX_NODE_EXE"));
        assert!(error.contains("release builds"));
    }

    #[test]
    fn debug_builds_honor_env_overrides_for_the_repo_layout() {
        let path = decide_install_path(
            Some(std::ffi::OsString::from("D:\\repo\\.wayfinder\\temp\\node.exe")),
            true,
            "CC_FIX_NODE_EXE",
            PathBuf::from("C:\\Program Files\\EnvAlign\\runtime\\node.exe"),
        )
        .unwrap();
        assert_eq!(path, PathBuf::from("D:\\repo\\.wayfinder\\temp\\node.exe"));
    }

    #[test]
    fn only_known_page_replies_are_accepted() {
        assert_eq!(page_reply("EnvAlign:received:1"), Some(PageReply::Received));
        assert_eq!(page_reply("EnvAlign:stay:2"), Some(PageReply::Stay));
        assert_eq!(page_reply("EnvAlign:hide:3"), Some(PageReply::Hide));
        assert_eq!(page_reply("EnvAlign:quit:0"), Some(PageReply::Quit));
        assert_eq!(page_reply("EnvAlign:show:4"), Some(PageReply::Show));
        assert_eq!(page_reply("EnvAlign:on:5"), Some(PageReply::On));
        assert_eq!(page_reply("EnvAlign:off:6"), Some(PageReply::Off));
        assert_eq!(page_reply("EnvAlign:busy:7"), Some(PageReply::Busy));
        for other in ["环境特征对齐器", "EnvAlign:quit", "EnvAlign:quit:x", "EnvAlign:quit:1:2", "EnvAlign:run:1", "quit:1", ""] {
            assert_eq!(page_reply(other), None, "{other}");
        }
    }

    #[test]
    fn a_busy_browser_profile_is_skipped() {
        assert_eq!(choose_profile(0, |_| false), 0);
        assert_eq!(choose_profile(0, |index| index == 0), 1);
        assert_eq!(choose_profile(0, |index| index < 3), 3);
        assert_eq!(choose_profile(1, |_| false), 1);
        assert_eq!(choose_profile(0, |_| true), PROFILES - 1);
        assert_eq!(choose_profile(99, |_| false), PROFILES - 1);
        let root = PathBuf::from("root");
        assert_eq!(profile_directory(&root, 0), root);
        assert_eq!(profile_directory(&root, 1), root.join("webview-2"));
    }

    #[test]
    fn an_unused_browser_profile_is_not_busy() {
        let root = std::env::temp_dir().join(format!("envalign-profile-{}", std::process::id()));
        assert!(!profile_busy(&root));
        std::fs::create_dir_all(root.join("EBWebView")).unwrap();
        assert!(!profile_busy(&root));
        std::fs::write(root.join("EBWebView").join("lockfile"), b"").unwrap();
        assert!(!profile_busy(&root));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn the_scan_names_the_cause_that_needs_action_first() {
        let user = || Some("文件坏了".to_string());
        assert_eq!(pick_cause(false, true, false, false, user()), Cause::NoWebview);
        assert_eq!(pick_cause(true, true, false, false, user()), Cause::NeedsUser("文件坏了".into()));
        assert_eq!(pick_cause(true, true, false, false, None), Cause::ProfileBusy);
        assert_eq!(pick_cause(true, false, false, false, None), Cause::ProfileLocked);
        assert_eq!(pick_cause(true, false, true, false, None), Cause::NoBackend);
        assert_eq!(pick_cause(true, false, true, true, None), Cause::Unknown);
        assert!(!Cause::NoWebview.relaunch_may_help() && !Cause::NeedsUser("x".into()).relaunch_may_help());
        assert!(Cause::ProfileBusy.relaunch_may_help() && Cause::Unknown.relaunch_may_help());
    }

    #[test]
    fn scan_output_is_read_safely() {
        assert_eq!(problems_in(r#"{"ok":true,"problems":[]}"#.as_bytes()), None);
        assert_eq!(problems_in(b"not json"), None);
        assert_eq!(problems_in(b"{}"), None);
        assert_eq!(
            problems_in(r#"{"problems":[{"cause":"磁盘满了","fix":"清空间"},{"cause":1}]}"#.as_bytes()),
            Some("磁盘满了。怎么办：清空间。".into())
        );
    }

    #[test]
    fn folder_and_backend_checks_tell_good_from_bad() {
        let root = std::env::temp_dir().join(format!("envalign-write-{}", std::process::id()));
        assert!(folder_writable(&root));
        assert_eq!(std::fs::read_dir(&root).unwrap().count(), 0);
        std::fs::write(root.join("file"), b"").unwrap();
        assert!(!folder_writable(&root.join("file")));
        std::fs::remove_dir_all(&root).unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/?token=x", listener.local_addr().unwrap());
        assert!(backend_answers(&url));
        drop(listener);
        assert!(!backend_answers(&url));
        assert!(!backend_answers("http://nonsense/"));
    }

    #[test]
    fn the_form_address_drops_the_one_time_token() {
        assert_eq!(form_address("http://127.0.0.1:5000/?token=abc").unwrap(), "http://127.0.0.1:5000/?form=1");
        assert!(form_address("https://evil/").is_err());
        assert!(form_address("http://").is_err());
        assert_eq!(page_reply("EnvAlign:form:1"), Some(PageReply::Form));
        assert_eq!(page_reply("EnvAlign:formclose:2"), Some(PageReply::FormClose));
    }

    #[test]
    fn relaunch_arguments_are_checked() {
        let parse = |list: &[&str]| relaunch_request(list.iter().map(|item| item.to_string()));
        assert_eq!(parse(&["app"]), None);
        assert_eq!(parse(&["app", RELAUNCH, "1", "42"]), Some((1, 42)));
        assert_eq!(parse(&["app", RELAUNCH, "0", "42"]), None);
        assert_eq!(parse(&["app", RELAUNCH, "1"]), None);
        assert_eq!(parse(&["app", RELAUNCH, "x", "42"]), None);
    }

    #[test]
    fn absent_overrides_fall_back_to_the_install_directory() {
        let fallback = PathBuf::from("C:\\Program Files\\EnvAlign\\core\\sidecar.js");
        let path = decide_install_path(None, false, "CC_FIX_GUI_SIDECAR", fallback.clone()).unwrap();
        assert_eq!(path, fallback);
    }
}

fn spawn_sidecar() -> Result<(Child, ReadyMessage), String> {
    let executable = std::env::current_exe().map_err(|error| error.to_string())?;
    let install_root = executable
        .parent()
        .ok_or("desktop executable has no parent")?;
    let node = resolve_component_path(
        "CC_FIX_NODE_EXE",
        install_root.join("runtime").join("node.exe"),
    )?;
    let script = resolve_component_path(
        "CC_FIX_GUI_SIDECAR",
        install_root.join("core").join("sidecar.js"),
    )?;
    // helper 不经环境变量传递：sidecar 内的 runtime 以 bundle 相对布局解析
    // （core/../native），与安装目录内路径一致（issue #53）。
    let bootstrap = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let session_id = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let mut child = Command::new(&node)
        .arg(&script)
        .env("CC_FIX_GUI_TOKEN", &bootstrap)
        .env("CC_FIX_GUI_SESSION_ID", &session_id)
        .env("CC_FIX_DESKTOP", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(NO_WINDOW)
        .spawn()
        .map_err(|error| format!("unable to start private Node runtime: {error}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or("sidecar stdout was not captured")?;
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let result = BufReader::new(stdout).read_line(&mut line).map(|_| line);
        let _ = sender.send(result);
    });
    let line = receiver
        .recv_timeout(Duration::from_secs(20))
        .map_err(|_| "sidecar readiness timed out".to_string())?
        .map_err(|error| format!("sidecar readiness failed: {error}"))?;
    let ready: ReadyMessage = serde_json::from_str(&line)
        .map_err(|error| format!("invalid sidecar readiness: {error}"))?;
    if ready.r#type != "ready"
        || ready.session_id != session_id
        || !ready.url.starts_with("http://127.0.0.1:")
        || !ready.url.contains(&bootstrap)
    {
        let _ = child.kill();
        return Err("sidecar readiness identity did not match this desktop session".into());
    }
    Ok((child, ready))
}

/// 建一个进程组并把进程放进去；组的句柄一关（包括软件被强行结束），组里的进程全部跟着结束。
#[cfg(windows)]
fn assign_to_kill_job(
    process: windows_sys::Win32::Foundation::HANDLE,
    extra_limits: u32,
) -> Result<isize, String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
        SetInformationJobObject,
    };
    let job = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
    if job.is_null() {
        return Err(format!(
            "unable to create job: {}",
            std::io::Error::last_os_error()
        ));
    }
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | extra_limits;
    let configured = unsafe {
        SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &limits as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        )
    };
    let assigned = configured != 0 && unsafe { AssignProcessToJobObject(job, process) } != 0;
    if !assigned {
        let error = std::io::Error::last_os_error();
        unsafe {
            CloseHandle(job);
        }
        return Err(format!("unable to assign job: {error}"));
    }
    Ok(job as isize)
}

#[cfg(windows)]
fn assign_kill_on_close_job(child: &Child) -> Result<isize, String> {
    use std::os::windows::io::AsRawHandle;
    assign_to_kill_job(child.as_raw_handle() as *mut _, 0)
}

/// 软件自己也进一个进程组，之后开的 WebView2 都在组里。软件被强行结束时它们跟着结束，
/// 不会留下来占着浏览器数据，害得下次窗口打不开。句柄故意不关，留到进程结束。
#[cfg(windows)]
fn join_own_job() -> Result<(), String> {
    use windows_sys::Win32::System::JobObjects::JOB_OBJECT_LIMIT_BREAKAWAY_OK;
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    // 允许脱离：自动重开时，新开的那个不能跟着旧的一起结束
    assign_to_kill_job(unsafe { GetCurrentProcess() }, JOB_OBJECT_LIMIT_BREAKAWAY_OK).map(|_| ())
}

#[cfg(not(windows))]
fn join_own_job() -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(not(windows))]
trait CommandFlags {
    fn creation_flags(&mut self, _: u32) -> &mut Self;
}
#[cfg(not(windows))]
impl CommandFlags for Command {
    fn creation_flags(&mut self, _: u32) -> &mut Self {
        self
    }
}

#[cfg(windows)]
fn show_native_error(message: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MessageBoxW};
    let title: Vec<u16> = "环境特征对齐器 启动失败\0".encode_utf16().collect();
    let text: Vec<u16> = format!("{message}\0").encode_utf16().collect();
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            text.as_ptr(),
            title.as_ptr(),
            MB_OK | MB_ICONERROR,
        );
    }
}

#[cfg(not(windows))]
fn show_native_error(message: &str) {
    eprintln!("环境特征对齐器 startup failed: {message}");
}

/// 弹出带自定义按钮的窗口，返回点了哪个。watch 变成真时自动收起，返回 FINISHED；
/// timeout 是（多少秒没选，就当点了哪个）。
#[cfg(windows)]
fn problem_dialog(
    title: &str,
    body: &str,
    buttons: &[(i32, &str)],
    watch: Option<&AtomicBool>,
    timeout: Option<(u32, i32)>,
) -> i32 {
    use windows_sys::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows_sys::Win32::UI::Controls::{
        TASKDIALOG_BUTTON, TASKDIALOGCONFIG, TDE_FOOTER, TDF_CALLBACK_TIMER,
        TDF_SHOW_PROGRESS_BAR, TDF_SIZE_TO_CONTENT, TDM_CLICK_BUTTON, TDM_SET_ELEMENT_TEXT,
        TDM_SET_PROGRESS_BAR_POS, TDN_CREATED, TDN_TIMER, TaskDialogIndirect,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{PostMessageW, SendMessageW, SetForegroundWindow};

    struct Rules<'a> {
        watch: Option<&'a AtomicBool>,
        timeout: Option<(u32, i32)>,
        first_button: i32,
    }

    unsafe extern "system" fn on_event(
        window: HWND,
        event: u32,
        elapsed: WPARAM,
        _: LPARAM,
        rules: isize,
    ) -> i32 {
        unsafe {
            if event == TDN_CREATED as u32 {
                SetForegroundWindow(window);
            }
            let rules = &*(rules as *const Rules);
            if rules.timeout.is_some() && (event == TDN_CREATED as u32 || event == TDN_TIMER as u32) {
                // 做完一步填一截；下面写正在做什么
                let stage = STAGE.load(Ordering::SeqCst);
                let text: Vec<u16> = stage_text(stage).encode_utf16().chain([0]).collect();
                SendMessageW(window, TDM_SET_PROGRESS_BAR_POS as u32, stage * 100 / STAGES, 0);
                SendMessageW(window, TDM_SET_ELEMENT_TEXT as u32, TDE_FOOTER as usize, text.as_ptr() as isize);
            }
            if event == TDN_TIMER as u32 {
                let press = if rules.watch.is_some_and(|watch| watch.load(Ordering::SeqCst)) {
                    Some(rules.first_button)
                } else {
                    rules
                        .timeout
                        .filter(|(seconds, _)| elapsed >= *seconds as usize * 1000)
                        .map(|(_, button)| button)
                };
                if let Some(button) = press {
                    PostMessageW(window, TDM_CLICK_BUTTON as u32, button as usize, 0);
                }
            }
        }
        0
    }

    let rules = Rules { watch, timeout, first_button: buttons[0].0 };
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (caption, title, body) = (wide("环境特征对齐器"), wide(title), wide(body));
    let labels: Vec<Vec<u16>> = buttons.iter().map(|(_, label)| wide(label)).collect();
    let buttons: Vec<TASKDIALOG_BUTTON> = buttons
        .iter()
        .zip(&labels)
        .map(|((id, _), label)| TASKDIALOG_BUTTON { nButtonID: *id, pszButtonText: label.as_ptr() })
        .collect();
    let mut config: TASKDIALOGCONFIG = unsafe { std::mem::zeroed() };
    config.cbSize = std::mem::size_of::<TASKDIALOGCONFIG>() as u32;
    config.dwFlags = TDF_CALLBACK_TIMER | TDF_SIZE_TO_CONTENT;
    let footer = wide(stage_text(STAGE.load(Ordering::SeqCst)));
    if timeout.is_some() {
        config.dwFlags |= TDF_SHOW_PROGRESS_BAR;
        config.pszFooter = footer.as_ptr();
    }
    config.pszWindowTitle = caption.as_ptr();
    config.pszMainInstruction = title.as_ptr();
    config.pszContent = body.as_ptr();
    config.cButtons = buttons.len() as u32;
    config.pButtons = buttons.as_ptr();
    config.nDefaultButton = buttons[0].nButtonID;
    config.pfCallback = Some(on_event);
    config.lpCallbackData = &rules as *const Rules as isize;
    let mut chosen = CLOSE;
    let result = unsafe {
        TaskDialogIndirect(&config, &mut chosen, std::ptr::null_mut(), std::ptr::null_mut())
    };
    if watch.is_some_and(|watch| watch.load(Ordering::SeqCst)) {
        return FINISHED;
    }
    if result < 0 {
        // 弹窗本身没显示出来：有默认做法就照做，不让人干等
        if let Some((_, button)) = timeout {
            return button;
        }
        show_native_error("窗口打不开，提示窗口也没能显示。请重启电脑后再打开。");
        return CLOSE;
    }
    chosen
}

#[cfg(not(windows))]
fn problem_dialog(
    title: &str,
    body: &str,
    _: &[(i32, &str)],
    _: Option<&AtomicBool>,
    timeout: Option<(u32, i32)>,
) -> i32 {
    eprintln!("环境特征对齐器: {title}\n{body}");
    timeout.map_or(CLOSE, |(_, id)| id)
}

/// 主线程卡住时，正常退出也会卡，只能直接结束。Node 在同一个进程组里，会跟着结束。
#[cfg(windows)]
fn terminate_now() -> ! {
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, TerminateProcess};
    unsafe {
        TerminateProcess(GetCurrentProcess(), 1);
    }
    std::process::abort()
}

#[cfg(not(windows))]
fn terminate_now() -> ! {
    std::process::exit(1)
}

fn main() {
    let attempt = match relaunch_request(std::env::args()) {
        Some((attempt, previous)) => {
            wait_for_exit(previous);
            attempt
        }
        None => 0,
    };
    let own_job = join_own_job();
    let application = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // 已经开着（可能在后台）时再打开一次：把原来的窗口叫出来
            log(app, "INFO", "opened again; showing the existing window");
            show_window(app);
        }))
        .setup(move |app| {
            // T21：脱敏滚动诊断日志（%APPDATA%\envalign\logs\desktop.log）
            let log_directory = configured_path(
                "CC_FIX_DIAGNOSTIC_DIR",
                std::env::var_os("APPDATA")
                    .map(PathBuf::from)
                    .unwrap_or_else(|| PathBuf::from("."))
                    .join("envalign")
                    .join("logs"),
            );
            let diagnostic_log = DiagnosticLog::new(log_directory);
            app.manage(diagnostic_log);
            let handle = app.handle().clone();
            std::panic::set_hook(Box::new(move |info| {
                log(&handle, "ERROR", &format!("panic: {info}"));
            }));
            let diagnostic_log = app.state::<DiagnosticLog>();
            diagnostic_log.record(
                "INFO",
                &format!("desktop shell starting; build {BUILD}; attempt {}", attempt + 1),
            );
            if let Err(error) = &own_job {
                diagnostic_log.record("WARN", &format!("own job unavailable: {error}"));
            }

            let (mut child, ready) = match spawn_sidecar() {
                Ok(result) => result,
                Err(error) => {
                    diagnostic_log.record("ERROR", &format!("sidecar spawn failed: {error}"));
                    show_native_error(&error);
                    return Err(std::io::Error::other(error).into());
                }
            };
            diagnostic_log.record("INFO", "sidecar ready; session established");
            #[cfg(windows)]
            let job = match assign_kill_on_close_job(&child) {
                Ok(job) => job,
                Err(error) => {
                    let _ = child.kill();
                    diagnostic_log.record("ERROR", &format!("sidecar job assignment failed: {error}"));
                    show_native_error(&error);
                    return Err(std::io::Error::other(error).into());
                }
            };
            app.manage(Sidecar {
                child: Mutex::new(Some(child)),
                #[cfg(windows)]
                job,
            });
            diagnostic_log.record("INFO", "sidecar job assigned");
            app.manage(CloseGate::default());
            app.manage(LastState(Mutex::new("正在查".into())));
            // 先建窗口，和原版走同一条路；图标等到真要留在后台时才建
            // 上次的浏览器进程可能正在退出，先等一小会儿；还占着就换一份干净的
            let mut profiles = app.path().app_local_data_dir()?;
            if !folder_writable(&profiles) {
                diagnostic_log.record("WARN", "browser data folder is not writable; using the temp folder");
                profiles = std::env::temp_dir().join("envalign-webview");
            }
            let first = attempt.min(PROFILES - 1);
            let waiting = Instant::now();
            while attempt == 0
                && profile_busy(&profile_directory(&profiles, 0))
                && waiting.elapsed() < Duration::from_secs(3)
            {
                std::thread::sleep(Duration::from_millis(200));
            }
            let profile =
                choose_profile(first, |index| profile_busy(&profile_directory(&profiles, index)));
            diagnostic_log.record(
                if profile == 0 { "INFO" } else { "WARN" },
                &format!("browser profile {} of {PROFILES}", profile + 1),
            );
            match tauri::webview_version() {
                Ok(version) => diagnostic_log.record("INFO", &format!("webview2 runtime {version}")),
                Err(error) => {
                    diagnostic_log.record("ERROR", &format!("webview2 runtime not found: {error}"));
                    window_unavailable(app.handle(), attempt, &Cause::NoWebview, "", &AtomicBool::new(false));
                }
            }
            STAGE.store(1, Ordering::SeqCst);
            app.manage(Opening {
                address: ready.url.clone(),
                profile: profile_directory(&profiles, profile),
            });
            let done = watch_step(
                app.handle(),
                "show main window",
                if attempt == 0 { 10 } else { 20 },
                move |app, finished| {
                    let cause = scan(app);
                    if attempt == 0 && cause.relaunch_may_help() && !needs_repair(app, &cause, finished) {
                        return;
                    }
                    window_unavailable(app, attempt, &cause, "", finished);
                },
            );
            diagnostic_log.record("INFO", "creating main window");
            // 页面真的显示出来才算打开了；只有一个空白窗口不算
            let (loaded, titled) = (done.clone(), done.clone());
            let url = ready.url.parse()?;
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                    .data_directory(profile_directory(&profiles, profile))
                    .title("环境特征对齐器")
                    .inner_size(1120.0, 760.0)
                    .min_inner_size(840.0, 620.0)
                    // 告诉网页：这个启动器支持留在后台，可以显示开关
                    .initialization_script("window.envalignShell = 2;")
                    .on_document_title_changed(move |window, title| {
                        titled.store(true, Ordering::SeqCst);
                        handle_page_reply(window.app_handle(), &title);
                    })
                    .on_page_load(move |window, payload| {
                        if payload.event() == PageLoadEvent::Finished {
                            loaded.store(true, Ordering::SeqCst);
                            STAGE.store(STAGES, Ordering::SeqCst);
                            log(window.app_handle(), "INFO", "page loaded");
                        }
                    })
                    .build();
            if let Err(error) = window {
                done.store(true, Ordering::SeqCst);
                diagnostic_log.record("ERROR", &format!("main window failed: {error}"));
                let cause = scan(app.handle());
                let detail = format!("\n出错信息：{error}");
                window_unavailable(app.handle(), attempt, &cause, &detail, &AtomicBool::new(false));
                return Err(error.into());
            }
            STAGE.fetch_max(2, Ordering::SeqCst);
            diagnostic_log.record("INFO", "main window created");
            Ok(())
        })
        .build(tauri::generate_context!());
    let application = match application {
        Ok(application) => application,
        Err(error) => {
            show_native_error(&format!("桌面窗口初始化失败：{error}"));
            return;
        }
    };
    application.run(|app, event| {
        // 最小化也留在托盘。左边点图标会调用 show_window：显示、取消最小化并聚焦。
        if let tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Resized(_),
            ..
        } = &event
            && label == "main"
        {
            if let Some(window) = app.get_webview_window("main")
                && window.is_visible().unwrap_or(false)
                && window.is_minimized().unwrap_or(false)
            {
                hide_window(app);
            }
            return;
        }
        // 只管主窗口；反馈小窗口点 × 就是关掉它自己
        if let tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } = &event
            && label == "main"
        {
            api.prevent_close();
            ask_page_to_close(app, false);
            return;
        }
        if matches!(
            event,
            tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }
        ) {
            if let Some(log) = app.try_state::<DiagnosticLog>() {
                log.record("INFO", "desktop shell exiting; sidecar termination follows");
            }
            if let Some(state) = app.try_state::<Sidecar>() {
                if let Ok(mut child) = state.child.lock() {
                    if let Some(mut process) = child.take() {
                        let _ = process.kill();
                        let _ = process.wait();
                    }
                }
            }
        }
    });
}
