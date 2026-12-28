#define MyAppName "环境特征对齐器"
#define MyAppVersion "0.3.0"
#define MyAppPublisher "EnvAlign"
#define MyAppExeName "EnvAlign.exe"

[Setup]
AppId={{4C3C890A-82CD-4D32-B201-A74FBD7B68DC}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\EnvAlign
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
DisableDirPage=no
UsePreviousAppDir=yes
OutputDir=output
OutputBaseFilename=EnvAlign-Setup-v0.3.0
Compression=lzma2/ultra64
SolidCompression=yes
LZMADictionarySize=32768
LZMANumFastBytes=128
WizardStyle=modern
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\EnvAlign.exe
; 卸载程序单独放一个文件夹，不散在外面
UninstallFilesDir={app}\uninstall
VersionInfoCompany=EnvAlign
VersionInfoDescription=EnvAlign Setup
VersionInfoVersion=0.3.0.0

; 程序开着时，先提醒关掉再安装或卸载。这个名字由 EnvAlign.exe 的单实例功能创建。
AppMutex=com.envalign.desktop-sim

[Messages]
SetupAppRunningError=%1 还开着，可能在屏幕右下角的图标里。%n%n请先完全关闭它（右键点图标，选“完全关闭”），再点“确定”继续；点“取消”退出。
UninstallAppRunningError=%1 还开着，可能在屏幕右下角的图标里。%n%n请先完全关闭它（右键点图标，选“完全关闭”），再点“确定”继续；点“取消”退出。

[Tasks]
Name: "compactruntime"; Description: "使用 Windows 无损压缩节省运行时磁盘空间（支持的 NTFS 卷）"; Flags: checkedonce
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加任务:"; Flags: checkedonce

[InstallDelete]
; 旧版散在最外层的文件。新版已放进 uninstall 和 licenses 文件夹；旧的卸载程序不会先还原设置，不能留着。
Type: files; Name: "{app}\unins000.exe"
Type: files; Name: "{app}\unins000.dat"
Type: files; Name: "{app}\LICENSE.txt"
Type: files; Name: "{app}\runtime\NODE-LICENSE.txt"

[Files]
Source: "payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\{#MyAppName} 命令提示符"; Filename: "{cmd}"; Parameters: "/K ""{app}\bin\envalign.cmd"" --help"
; 窗口打不开时也能用
Name: "{group}\{#MyAppName} 导出诊断包"; Filename: "{cmd}"; Parameters: "/K ""{app}\bin\envalign.cmd"" diagnose"
Name: "{userdesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
; 可选的系统压缩，非 NTFS 或不支持时保留原文件。无需联网。
Filename: "{sys}\compact.exe"; Parameters: "/C /EXE:XPRESS8K /I /Q ""{app}\runtime\node.exe"""; Flags: runhidden waituntilterminated skipifdoesntexist; Tasks: compactruntime
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall skipifsilent shellexec

[Code]
const
  UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{4C3C890A-82CD-4D32-B201-A74FBD7B68DC}_is1';

{ 覆盖安装前先查有没有没做完的还原。只读状态文件，不运行任何已安装的程序。
  程序已经卸载、只剩状态文件时放行：重新安装正是为了继续还原。 }
function InitializeSetup: Boolean;
var
  Location, StateFile: String;
  State: AnsiString;
begin
  Result := True;
  if not RegQueryStringValue(HKCU, UninstallKey, 'InstallLocation', Location) then exit;
  if not FileExists(AddBackslash(Location) + '{#MyAppExeName}') then exit;
  StateFile := ExpandConstant('{userappdata}\envalign\state.json');
  if not FileExists(StateFile) then exit;
  if LoadStringFromFile(StateFile, State) then
    if (Pos('"activeTransactionId":null', State) > 0) and (Pos('"health":"recovery_required"', State) = 0) then exit;
  Result := False;
  if WizardSilent then exit;
  Result := MsgBox('上次的还原可能没有做完，或者状态读不出来。' + #13#10#13#10 + '建议点“否”，先打开现在的程序，点“继续恢复”，成功后再安装。' + #13#10#13#10 + '仍要覆盖安装吗？', mbError, MB_YESNO or MB_DEFBUTTON2) = IDYES;
end;

{ 卸载前先还原设置。还原失败就停止卸载，因为还原工具和程序在一起，卸了就没法还原。 }
function RunCore(Command: String; var ResultCode: Integer): Boolean;
var
  AppDir: String;
begin
  AppDir := ExpandConstant('{app}');
  Result := FileExists(AppDir + '\runtime\node.exe') and FileExists(AppDir + '\core\index.js');
  if Result then
    Result := Exec(AppDir + '\runtime\node.exe', '"' + AppDir + '\core\index.js" persist ' + Command, AppDir, SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

function InitializeUninstall: Boolean;
var
  ResultCode: Integer;
begin
  Result := False;
  if not RunCore('uninstall-check', ResultCode) or ((ResultCode <> 0) and (ResultCode <> 40)) then begin
    if UninstallSilent then exit;
    Result := MsgBox('查不出电脑设置有没有还原。' + #13#10#13#10 + '建议点“否”，先关掉本程序，再重新打开它，点“还原日常配置”。' + #13#10 + '如果点“是”，程序会被卸载，但时区、语言等设置可能留在改过的状态。' + #13#10#13#10 + '仍要卸载吗？', mbError, MB_YESNO or MB_DEFBUTTON2) = IDYES;
    exit;
  end;
  if ResultCode = 0 then begin
    Result := True;
    exit;
  end;
  if not UninstallSilent then
    if MsgBox('电脑设置还没有还原。' + #13#10#13#10 + '点“是”：先还原，再卸载。你中途自己改过的设置会保留。可能要等一两分钟，期间没有窗口，请不要关机。' + #13#10 + '点“否”：取消卸载。', mbConfirmation, MB_YESNO) <> IDYES then exit;
  Result := RunCore('uninstall-restore', ResultCode) and (ResultCode = 0);
  if (not Result) and (not UninstallSilent) then
    MsgBox('还原没有完成，所以已停止卸载，程序和备份都还在。' + #13#10#13#10 + '请先关掉本程序，再重新打开它，点“继续恢复”或“还原日常配置”，成功后再卸载。', mbError, MB_OK);
end;


