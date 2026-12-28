import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { braveLanguageListSteps } from "./brave-language-list.mjs";

const exec = promisify(execFile);
const branches = {
  brave:"Software\\Policies\\BraveSoftware\\Brave",
  chrome:"Software\\Policies\\Google\\Chrome",
  edge:"Software\\Policies\\Microsoft\\Edge",
};
const textNames = {
  brave:["ApplicationLocaleValue","WebRtcIPHandling"],
  chrome:["WebRtcIPHandling"],
  edge:["DefinePreferredLanguages","WebRtcLocalhostIpHandling"],
};
// Fixed vendor key and single validated value. Caller input is data, not PowerShell.
const script = [
  "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8",
  "$branch=[string]$request.branch;$name=[string]$request.name",
  "function Read-Cell($key){",
  "  if($null -eq $key -or $name -notin $key.GetValueNames()){return $null}",
  "  $kind=$key.GetValueKind($name);$value=$null",
  "  if($kind -eq [Microsoft.Win32.RegistryValueKind]::String){$value=[string]$key.GetValue($name,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)}",
  "  $type=if($kind -eq [Microsoft.Win32.RegistryValueKind]::String){'REG_SZ'}else{[string]$kind}",
  "  return @{type=$type;value=$value}",
  "}",
  "function Read-Machine {",
  "  foreach($view in 'Registry64','Registry32'){",
  "    $root=[Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine',$view)",
  "    try{$key=$root.OpenSubKey($branch,$false);try{$cell=Read-Cell $key;if($null-ne $cell){return $cell}}finally{if($key){$key.Dispose()}}}finally{$root.Dispose()}",
  "  }",
  "  return $null",
  "}",
  "function Same-Cell($actual,$expected){",
  "  if($null-eq $actual -or $null-eq $expected){return ($null-eq $actual -and $null-eq $expected)}",
  "  return ($actual.type -ceq $expected.type -and $actual.value -ceq $expected.value)",
  "}",
  "$root=[Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser','Default')",
  "try {",
  "  $key=$root.OpenSubKey($branch,$false)",
  "  try{$user=Read-Cell $key}finally{if($key){$key.Dispose()}}",
  "  $machine=Read-Machine",
  "  if($request.method -eq 'read'){ @{machine=$machine;user=$user}|ConvertTo-Json -Compress -Depth 4;return }",
  "  if(-not(Same-Cell $user $request.expected) -or ($request.checkMachine -and $null-ne $machine)){ 'false';return }",
  "  if($null-eq $request.desired){",
  "    $write=$root.OpenSubKey($branch,$true)",
  "    if($write){try{$write.DeleteValue($name,$false)}finally{$write.Dispose()}}",
  "  }else{",
  "    $write=$root.CreateSubKey($branch)",
  "    try{$write.SetValue($name,[string]$request.desired.value,[Microsoft.Win32.RegistryValueKind]::String)}finally{$write.Dispose()}",
  "  }",
  "  'true'",
  "}finally{$root.Dispose()}"
].join("\n");

function validCell(value) {
  return value === null || value?.type === "REG_SZ" && typeof value.value === "string" && !value.value.includes("\0");
}

export function createBraveRegistry(name = "ApplicationLocaleValue") {
  return createChromiumTextRegistry("brave",name);
}

export function createChromiumTextRegistry(browser,name) {
  if (!Object.hasOwn(textNames,browser) || !textNames[browser].includes(name)) throw Error("不支持的浏览器文本策略");
  async function invoke(request) {
    if (process.platform !== "win32") throw Error("Brave 注册表策略只适用于 Windows");
    const encoded = Buffer.from(JSON.stringify({...request,name,branch:branches[browser]}),"utf8").toString("base64");
    const data = "$request=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + encoded + "'))|ConvertFrom-Json\n";
    const command = data + script;
    const exe = path.join(process.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
    const {stdout} = await exec(exe,["-NoLogo","-NoProfile","-NonInteractive","-EncodedCommand",
      Buffer.from(command,"utf16le").toString("base64")],{windowsHide:true,timeout:7000,encoding:"utf8"});
    return JSON.parse(stdout.trim());
  }
  return {
    read: () => invoke({method:"read"}),
    compareAndWrite(expected,desired,{checkMachine}) {
      if (!validCell(expected) || !validCell(desired)) throw Error("Brave 策略不是可安全恢复的文本值");
      return invoke({method:"change",expected,desired,checkMachine:checkMachine===true});
    },
  };
}


async function invokeLanguageRegistry(browser,request) {
  if (process.platform!=="win32") throw Error("浏览器注册表策略只适用于 Windows");
  const script = [
    "$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "$parentBranch=[string]$request.parentBranch;$branch=$parentBranch+'\\ForcedLanguages'",
    "function Read-List($hive,$view){",
    "  $base=[Microsoft.Win32.RegistryKey]::OpenBaseKey($hive,$view)",
    "  try{",
    "    $key=$base.OpenSubKey($branch,$false)",
    "    if(!$key){return $null}",
    "    try{",
    "      $rows=@(foreach($item in ($key.GetValueNames()|Sort-Object { $n=0;if([int]::TryParse($_,[ref]$n)){$n}else{[int]::MaxValue} })){",
    "        $kind=$key.GetValueKind($item);$data=$null",
    "        $type=if($kind -eq [Microsoft.Win32.RegistryValueKind]::String){'REG_SZ'}else{[string]$kind}",
    "        if($type -eq 'REG_SZ'){$data=[string]$key.GetValue($item,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)}",
    "        @{name=$item;type=$type;value=$data}",
    "      })",
    "      return @{hasSubkeys=($key.SubKeyCount -ne 0);values=$rows}",
    "    }finally{$key.Dispose()}",
    "  }finally{$base.Dispose()}",
    "}",
    "$machine=Read-List 'LocalMachine' 'Registry64'",
    "if($null-eq $machine){$machine=Read-List 'LocalMachine' 'Registry32'}",
    "$user=Read-List 'CurrentUser' 'Default'",
    "if($request.method -eq 'read'){@{machine=$machine;user=$user}|ConvertTo-Json -Compress -Depth 7;return}",
    "$expected=@{};$present=($null -ne $request.expected)",
    "if($present){foreach($row in $request.expected.values){$expected[$row.name]=$row.value}}",
    "function Matches($current){",
    "  if(!$present){return ($null -eq $current)}",
    "  if($null -eq $current -or $current.hasSubkeys -or $current.values.Count -ne $expected.Count){return $false}",
    "  foreach($row in $current.values){if($row.type -ne 'REG_SZ' -or !$expected.ContainsKey($row.name) -or $expected[$row.name] -cne $row.value){return $false}}",
    "  return $true",
    "}",
    "$root=[Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser','Default');$mutated=$false",
    "try {",
    "  foreach($op in $request.operations){",
    "    $actual=Read-List 'CurrentUser' 'Default'",
    "    if(!(Matches $actual) -or ($request.checkMachine -and $null -ne (Read-List 'LocalMachine' 'Registry64')) -or ($request.checkMachine -and $null -ne (Read-List 'LocalMachine' 'Registry32'))){",
    "      if($mutated){throw 'Brave 策略在写入期间改变'}else{'false';return}",
    "    }",
    "    switch($op.op){",
    "      'create_key' {$key=$root.CreateSubKey($branch);try{$present=$true}finally{$key.Dispose()}}",
    "      'set_value' {$key=$root.OpenSubKey($branch,$true);try{$key.SetValue($op.row.name,[string]$op.row.value,'String');$expected[$op.row.name]=$op.row.value}finally{if($key){$key.Dispose()}}}",
    "      'delete_value' {$key=$root.OpenSubKey($branch,$true);try{$key.DeleteValue($op.row.name,$true);$expected.Remove($op.row.name)}finally{if($key){$key.Dispose()}}}",
    "      'delete_key' {",
    "        $parent=$root.OpenSubKey($parentBranch,$true)",
    "        try{$parent.DeleteSubKey('ForcedLanguages',$true);$present=$false}finally{if($parent){$parent.Dispose()}}",
    "      }",
    "      default {throw '不支持的 Brave 列表操作'}",
    "    }",
    "    $mutated=$true",
    "  }",
    "  if(!(Matches (Read-List 'CurrentUser' 'Default'))){",
    "    if($mutated){throw 'Brave 列表读回不一致'}else{'false';return}",
    "  }",
    "  'true'",
    "}finally{$root.Dispose()}"
  ].join("\n");
  const exe=path.join(process.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  const data=Buffer.from(JSON.stringify({...request,parentBranch:branches[browser]}),"utf8").toString("base64");
  const input="$request=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+data+"'))|ConvertFrom-Json\n";
  const encoded=Buffer.from(input+script,"utf16le").toString("base64");
  if(encoded.length>28000)throw Error("Brave 网页语言列表过长，暂未写入");
  const {stdout}=await exec(exe,["-NoLogo","-NoProfile","-NonInteractive","-EncodedCommand",
    encoded],{windowsHide:true,timeout:7000,encoding:"utf8"});
  const result=JSON.parse(stdout.trim());
  if (request.method==="read" 
    ? !result || typeof result!=="object" || !Object.hasOwn(result,"user") || !Object.hasOwn(result,"machine")
    : typeof result!=="boolean") throw Error("Brave 网页语言策略返回了未知状态");
  return result;
}

export function readBraveLanguageList() {
  return invokeLanguageRegistry("brave",{method:"read"});
}

export function createBraveLanguageRegistry() {
  return createChromiumLanguageListRegistry("brave");
}

export function createChromiumLanguageListRegistry(browser) {
  if (!["brave","chrome"].includes(browser)) throw Error("不支持的浏览器语言列表策略");
  return {
    read:()=>invokeLanguageRegistry(browser,{method:"read"}),
    compareAndWrite(expected,desired,{checkMachine=false}={}) {
      const operations=braveLanguageListSteps(expected,desired).map(({op,row})=>({op,row}));
      return invokeLanguageRegistry(browser,{method:"change",expected,operations,checkMachine});
    }
  };
}

