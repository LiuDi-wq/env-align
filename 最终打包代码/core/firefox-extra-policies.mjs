const rtcPrefs = [
  "media.peerconnection.ice.default_address_only",
  "media.peerconnection.ice.no_host",
  "media.peerconnection.ice.proxy_only_if_behind_proxy",
];
const locked = value => ({ Value:value, Status:"locked" });
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function preferences(document) {
  if (!isObject(document) || (Object.hasOwn(document,"policies") && !isObject(document.policies))) return null;
  const policies = document.policies ?? {};
  if (Object.hasOwn(policies,"Preferences") && !isObject(policies.Preferences)) return null;
  return policies.Preferences ?? {};
}
function matches(actual, expected) {
  return isObject(actual) && Object.keys(actual).length === 2
    && actual.Value === expected.Value && actual.Status === expected.Status;
}
function setPreferences(document, values, baseline = document) {
  const result = { ...document };
  const policies = { ...document.policies };
  if (Object.keys(values).length || Object.hasOwn(baseline.policies ?? {},"Preferences")) policies.Preferences = values;
  else delete policies.Preferences;
  if (Object.keys(policies).length || Object.hasOwn(baseline,"policies")) result.policies = policies;
  else delete result.policies;
  return result;
}

function firefoxPreferencePolicy(keys, label, makeValues) {
  return {
    plan(document, targetLang, replaceExisting = false) {
      const existing = preferences(document);
      const expected = makeValues(targetLang);
      if (existing === null || !expected) return {state:"unread"};
      const changed = keys.filter(key=>!matches(existing[key],expected[key]));
      if (!changed.length) return {state:"unchanged"};
      if (!replaceExisting && changed.some(key=>Object.hasOwn(existing,key))) {
        return {state:"conflict",reason:"已有 Firefox " + label + "策略"};
      }
      const original = Object.fromEntries(keys.filter(key=>Object.hasOwn(existing,key)).map(key=>[key,existing[key]]));
      return {
        state:"ready", document:setPreferences(document,{...existing,...expected}),
        backup:{expected,original,hadPolicies:Object.hasOwn(document,"policies"),
          hadPreferences:Object.hasOwn(document.policies ?? {},"Preferences")},
      };
    },
    restore(document, backup) {
      const existing = preferences(document);
      if (!existing || !keys.every(key=>matches(existing[key],backup.expected[key]))) return {state:"kept"};
      const next = {...existing};
      for (const key of keys) {
        if (Object.hasOwn(backup.original,key)) next[key]=backup.original[key];
        else delete next[key];
      }
      const baseline = backup.hadPolicies ? {policies:backup.hadPreferences ? {Preferences:{}} : {}} : {};
      return {state:"restored",document:setPreferences(document,next,baseline)};
    }
  };
}

export const firefoxWebPolicy = firefoxPreferencePolicy(["intl.accept_languages"],"网页首选语言",language=>{
  try {
    const [locale] = Intl.getCanonicalLocales(language.split(".")[0].replaceAll("_","-"));
    const base=new Intl.Locale(locale).language;
    return {"intl.accept_languages":locked(locale === base ? locale : locale + "," + base)};
  } catch { return null; }
});
export const firefoxRtcPolicy = firefoxPreferencePolicy(rtcPrefs,"WebRTC IP 处理",()=>
  Object.fromEntries(rtcPrefs.map(key=>[key,locked(true)])));
