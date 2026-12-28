import fs from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

const centralSignature=0x02014b50;
const manifestName="res/multilocale.txt";
const canonical=locale=>{
  try { return Intl.getCanonicalLocales(locale.split(".")[0].replaceAll("_","-"))[0] ?? null; }
  catch { return null; }
};
const supports=(locales,target)=>locales.includes(target) || locales.includes(new Intl.Locale(target).language);

async function part(file,offset,size) {
  const buffer=Buffer.alloc(size);
  const {bytesRead}=await file.read(buffer,0,size,offset);
  return buffer.subarray(0,bytesRead);
}

async function builtInLocales(application) {
  const file=await fs.open(path.join(application,"omni.ja"),"r");
  try {
    const head=await part(file,0,64*1024);
    let offset=4;
    let directory=head;
    if (head.length<8 || head.readUInt32LE(offset)!==centralSignature) {
      const {size}=await file.stat();
      const tailSize=Math.min(size,65557);
      const tail=await part(file,size-tailSize,tailSize);
      const end=tail.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
      if (end<0 || end+22>tail.length) return null;
      directory=await part(file,tail.readUInt32LE(end+16),Math.min(tail.readUInt32LE(end+12),256*1024));
      offset=0;
    }
    while (offset+46<=directory.length && directory.readUInt32LE(offset)===centralSignature) {
      const nameLength=directory.readUInt16LE(offset+28);
      const name=directory.toString("utf8",offset+46,offset+46+nameLength);
      if (name===manifestName) {
        const length=directory.readUInt32LE(offset+20);
        const method=directory.readUInt16LE(offset+10);
        if (length>4096 || ![0,8].includes(method)) return null;
        const address=directory.readUInt32LE(offset+42);
        const local=await part(file,address,30);
        if(local.length!==30 || local.readUInt32LE(0)!==0x04034b50)return null;
        const data=await part(file,address+30+local.readUInt16LE(26)+local.readUInt16LE(28),length);
        if(data.length!==length)return null;
        const value=method===8 ? inflateRawSync(data,{maxOutputLength:4096}) : data;
        return value.toString("utf8").trim().split(/[,\s]+/).map(canonical).filter(Boolean);
      }
      offset+=46+nameLength+directory.readUInt16LE(offset+30)+directory.readUInt16LE(offset+32);
    }
    return null;
  } finally { await file.close(); }
}

async function profileLocales(root) {
  const ini=await fs.readFile(path.join(root,"profiles.ini"),"utf8").catch(error=>{
    if(error.code==="ENOENT")return "";
    throw error;
  });
  const sections=ini.split(/\r?\n(?=\[)/);
  const installDefaults=sections.filter(s=>/^\[Install/i.test(s.trim()))
    .map(s=>/^Default=(.+)$/mi.exec(s)?.[1].trim()).filter(Boolean);
  const profiles=sections.filter(s=>/^\[Profile\d+\]/i.test(s.trim()))
    .map(s=>/^Path=(.+)$/mi.exec(s)?.[1].trim()).filter(Boolean);
  const candidates=[...new Set(installDefaults.length ? installDefaults : profiles)];
  return Promise.all(candidates.map(async profile=>{
    const location=path.resolve(root,profile);
    if(process.platform==="win32" && !/^[a-z]:\\/i.test(location)) throw Error("Firefox profile is not on a local drive");
    const file=path.join(location,"extensions.json");
    const text=await fs.readFile(file,"utf8").catch(error=>{
      if(error.code==="ENOENT")return '{"addons":[]}';
      throw error;
    });
    const addons=JSON.parse(text).addons;
    if (!Array.isArray(addons)) throw Error("Unknown Firefox profile language metadata");
    return addons.filter(item=>item.active===true && !item.appDisabled && !item.userDisabled)
      .map(item=>/^langpack-([a-z0-9-]+)@firefox\.mozilla\.org$/i.exec(item.id)?.[1])
      .filter(Boolean).map(canonical).filter(Boolean);
  }));
}

export async function firefoxLanguageAvailability(application,language,roaming=process.env.APPDATA) {
  const target=canonical(language);
  if(!target || !roaming)return "unknown";
  try {
    const builtIn=await builtInLocales(application);
    if(builtIn?.length && supports(builtIn,target))return "available";
    const catalogs=await profileLocales(path.join(roaming,"Mozilla","Firefox"));
    const profileMatches=catalogs.map(locales=>supports(locales,target));
    if(profileMatches.length && profileMatches.every(Boolean))return "available";
    if (!builtIn?.length || profileMatches.some(Boolean))return "unknown";
    const distribution=await fs.readdir(path.join(application,"distribution","extensions")).catch(error=>{
      if(error.code==="ENOENT")return [];
      throw error;
    });
    if (distribution.some(name=>name.startsWith("langpack-"))) return "unknown";
    return "missing";
  } catch { return "unknown"; }
}
