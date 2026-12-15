'use strict';
const mongoose = require('mongoose');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const DEFAULTS = {
  autoForwardEnabled: true, albumForwardEnabled: true, antiCallEnabled: true, antiLinkEnabled: false,
  textReplaceEnabled: false, oldTextRules: [], removeTextRules: [], newText: '', captionEditing: true,
  mappings: [], allowedTypes: { image: true, video: true, document: true, text: false, voice: true, audio: true, sticker: false, album: true },
  autoRestartEnabled: true, tempCleanupEnabled: true, tempCleanupMinutes: 30,
  downloadTimeoutMs: 120000, downloadRetry: 3
};
let current = { ...DEFAULTS };
let SettingsModel;

function cleanSettings(input = {}) {
  const out = { ...DEFAULTS, ...input };
  out.allowedTypes = { ...DEFAULTS.allowedTypes, ...(input.allowedTypes || {}) };
  out.oldTextRules = Array.isArray(input.oldTextRules) ? input.oldTextRules.slice(0, 50).map(x => String(x).slice(0, 300)) : [];
  out.removeTextRules = Array.isArray(input.removeTextRules) ? input.removeTextRules.slice(0, 50).map(x => String(x).slice(0, 300)) : [];
  out.newText = String(input.newText || '').slice(0, 2000);
  out.mappings = Array.isArray(input.mappings) ? input.mappings.slice(0, 100).map(m => ({
    source: String(m.source || '').trim().slice(0, 100), target: String(m.target || '').trim().slice(0, 100),
    types: Array.isArray(m.types) ? m.types.filter(t => ['image','video','document','text','voice','audio','sticker','album'].includes(t)) : Object.keys(out.allowedTypes).filter(t => out.allowedTypes[t])
  })).filter(m => m.source && m.target) : [];
  out.downloadTimeoutMs = Math.min(600000, Math.max(10000, Number(out.downloadTimeoutMs) || 120000));
  out.downloadRetry = Math.min(10, Math.max(0, Number(out.downloadRetry) || 0));
  out.tempCleanupMinutes = Math.min(1440, Math.max(5, Number(out.tempCleanupMinutes) || 30));
  for (const k of ['autoForwardEnabled','albumForwardEnabled','antiCallEnabled','antiLinkEnabled','textReplaceEnabled','captionEditing','autoRestartEnabled','tempCleanupEnabled']) out[k] = Boolean(out[k]);
  for (const k of Object.keys(DEFAULTS.allowedTypes)) out.allowedTypes[k] = Boolean(out.allowedTypes[k]);
  return out;
}
function timingSafeEqual(a,b) { const aa=Buffer.from(String(a)); const bb=Buffer.from(String(b)); return aa.length===bb.length && crypto.timingSafeEqual(aa,bb); }
function attachDashboard(app, options) {
  const { config, sessions, onSettingsChanged, getRuntimeStatus } = options;
  const schema = new mongoose.Schema({ key: {type:String,unique:true}, value: {type: mongoose.Schema.Types.Mixed} }, { collection: 'raju_dashboard_settings', timestamps:true });
  SettingsModel = mongoose.models.RajuDashboardSettings || mongoose.model('RajuDashboardSettings', schema);
  const password = () => process.env.DASHBOARD_PASSWORD || '';
  const auth = (req,res,next) => {
    const expected=password(); const supplied=req.get('x-admin-password') || '';
    if (!expected || !timingSafeEqual(supplied, expected)) return res.status(401).json({success:false,error:'Unauthorized. Set DASHBOARD_PASSWORD in Heroku Config Vars.'});
    next();
  };
  app.get('/dashboard', (req,res) => res.sendFile(path.join(__dirname,'public','dashboard.html')));
  app.post('/api/admin/login',(req,res)=>{
    if (!password()) return res.status(503).json({success:false,error:'DASHBOARD_PASSWORD is not configured.'});
    if (!timingSafeEqual(req.body?.password || '',password())) return res.status(401).json({success:false,error:'Incorrect password.'});
    res.json({success:true});
  });
  app.get('/api/admin/settings',auth,(req,res)=>res.json({success:true,settings:current}));
  app.put('/api/admin/settings',auth,async(req,res)=>{
    try {
      const next=cleanSettings(req.body || {});
      if (!mongoose.connection.readyState) return res.status(503).json({success:false,error:'MongoDB is not connected.'});
      await SettingsModel.findOneAndUpdate({key:'main'},{key:'main',value:next},{upsert:true,new:true,setDefaultsOnInsert:true});
      current=next;
      if (typeof onSettingsChanged==='function') onSettingsChanged(current);
      res.json({success:true,settings:current});
    } catch(e) { res.status(500).json({success:false,error:e.message}); }
  });
  app.get('/api/admin/status',auth,async(req,res)=>{
    const sessionId=config.sessionId || 'wasi_session'; const session=sessions.get(sessionId);
    res.json({success:true,whatsapp:!!session?.isConnected,database:mongoose.connection.readyState===1,uptime:process.uptime(),memory:process.memoryUsage().rss,sessionId,details:typeof getRuntimeStatus==='function'?getRuntimeStatus():{}});
  });
  app.post('/api/admin/pairing-code',auth,async(req,res)=>{
    try {
      const phone=String(req.body?.phone || '').replace(/\D/g,'');
      if (!/^\d{8,15}$/.test(phone)) return res.status(400).json({success:false,error:'Enter phone number with country code, digits only.'});
      const sessionId=config.sessionId || 'wasi_session'; const session=sessions.get(sessionId);
      if (!session?.sock) return res.status(409).json({success:false,error:'WhatsApp session is not initialized. Wait for the bot to start.'});
      if (session.isConnected || session.isRegistered) return res.status(409).json({success:false,error:'This WhatsApp session is already registered/connected. Do not reset it just to request another code.'});
      const code=await session.sock.requestPairingCode(phone);
      res.json({success:true,code:String(code).match(/.{1,4}/g)?.join('-') || code});
    } catch(e) { res.status(500).json({success:false,error:e.message}); }
  });
  app.post('/api/admin/cleanup',auth,(req,res)=>{
    try {
      const tempDir=path.join(__dirname,'temp'); let removed=0;
      if (fs.existsSync(tempDir)) for (const name of fs.readdirSync(tempDir)) { const p=path.join(tempDir,name); try { const st=fs.statSync(p); if (st.isFile() && Date.now()-st.mtimeMs > 24*60*60*1000) { fs.unlinkSync(p); removed++; } } catch(_){} }
      res.json({success:true,removed});
    } catch(e) { res.status(500).json({success:false,error:e.message}); }
  });
  app.post('/api/admin/restart',auth,(req,res)=>{ res.json({success:true,message:'Dyno restart requested.'}); setTimeout(()=>process.exit(0),500); });
  return {
    getSettings:()=>current,
    load:async()=>{ if(mongoose.connection.readyState===1){ const doc=await SettingsModel.findOne({key:'main'}).lean(); if(doc?.value){current=cleanSettings(doc.value); if(onSettingsChanged)onSettingsChanged(current);} } return current; },
    setSettings:(v)=>{current=cleanSettings(v); if(onSettingsChanged)onSettingsChanged(current);}
  };
}
module.exports={attachDashboard,DEFAULTS};
