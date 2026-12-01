import { ESPLoader, Transport } from './vendor/esptool.js';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const starter = 'const int LED_PIN = 2;\n\nvoid setup() {\n  pinMode(LED_PIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_PIN, HIGH);\n  delay(500);\n  digitalWrite(LED_PIN, LOW);\n  delay(500);\n}\n';
const examples = {
  SerialTest: `void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("ESP32 ready");
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last >= 1000) {
    last = millis();
    Serial.println("ESP32 heartbeat");
  }
  while (Serial.available()) {
    Serial.write(Serial.read());
  }
}
`,
  Blink: starter,
  I2CScanner: `#include <Wire.h>

void setup() {
  Serial.begin(115200);
  Wire.begin();
}

void loop() {
  byte count = 0;
  for (byte address = 1; address < 127; ++address) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {
      Serial.printf("Found device at 0x%02X\\n", address);
      ++count;
    }
  }
  Serial.printf("Devices: %u\\n", count);
  delay(4000);
}
`,
  WiFiScan: `#include <WiFi.h>

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
}

void loop() {
  int count = WiFi.scanNetworks();
  for (int i = 0; i < count; ++i) {
    Serial.printf("%s (%d dBm)\\n", WiFi.SSID(i).c_str(), WiFi.RSSI(i));
  }
  Serial.printf("Scan result: %d\\n", count);
  WiFi.scanDelete();
  delay(5000);
}
`
};

const store = 'esp-workbench-pages-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(store)) || {}; } catch {}
const files = Object.assign(Object.create(null), saved.files || {'Sketch.ino':starter});
let current = 'Sketch.ino', port, reader, reading, busy = false;
$('repo').value = saved.repo || (location.hostname.endsWith('.github.io') ?
  location.hostname.split('.')[0] + '/' + (location.pathname.split('/')[1] || location.hostname) : '');
$('board').value = saved.board || 'esp32doit-devkit-v1';
$('libs').value = saved.libs || '';
function persist() {
  localStorage.setItem(store, JSON.stringify({files,repo:$('repo').value,board:$('board').value,libs:$('libs').value}));
}
function render() {
  $('file').replaceChildren(...Object.keys(files).map(name => new Option(name,name)));
  $('file').value = current;
  $('code').value = files[current];
}
render();
for (const name of Object.keys(examples)) $('examples').add(new Option(name,name));
$('examples').onchange=()=>{
  const name=$('examples').value;
  $('examples').value='';
  if (!name || !confirm('Load '+name+' in place of the current sketch?')) return;
  for(const key of Object.keys(files)) delete files[key];
  current='Sketch.ino';files[current]=examples[name];persist();render();
};
const log = text => { $('out').textContent = ($('out').textContent + text + '\n').slice(-80000); $('out').scrollTop = $('out').scrollHeight; };
const state = s => { $('state').textContent = s; };
function action(id, fn) {
  $(id).onclick = async () => {
    try { await fn(); } catch (e) { state('Action stopped'); log(e.message); }
  };
}
$('file').onchange = () => { current = $('file').value; render(); };
$('code').oninput = () => { files[current] = $('code').value; persist(); };
for (const id of ['repo','board','libs']) $(id).onchange = persist;
const validName = name => /^[A-Za-z0-9_][\w.-]*\.(ino|c|cpp|h|hpp|S|csv)$/.test(name);
action('add', () => {
  const name = prompt('File name', 'helpers.h');
  if (!name) return;
  if (!validName(name) || name in files) throw Error('Choose a unique Arduino source filename.');
  files[name]=''; current=name; render(); persist();
});
action('open', () => $('imports').click());
$('imports').onchange = async () => {
  try {
    const batch = [...$('imports').files];
    const main = batch.find(f=>f.name==='Sketch.ino') || batch.find(f=>f.name.endsWith('.ino'));
    const next = main ? Object.create(null) : Object.assign(Object.create(null), files);
    if (main && !confirm('Replace the current sketch with the selected files?')) return;
    for (const f of batch) {
      if (!validName(f.name)) throw Error('Unsupported filename: '+f.name);
      next[f===main ? 'Sketch.ino' : f.name] = await f.text();
    }
    for (const key of Object.keys(files)) delete files[key];
    Object.assign(files,next); current='Sketch.ino'; render(); persist();
  } catch(e) {log(e.message);} finally {$('imports').value='';}
};
action('save', () => {
  const url=URL.createObjectURL(new Blob([files[current]]));
  const a=document.createElement('a'); a.href=url; a.download=current; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
async function connect() {
  if (!navigator.serial) throw Error('Open this HTTPS page in desktop Chrome or Edge.');
  port = await navigator.serial.requestPort();
  $('connect').textContent='Change USB device'; state('USB device selected');
}
action('connect',connect);
async function stopMonitor() {
  if (reader) await reader.cancel();
  if (reading) await reading;
}
action('monitor', async () => {
  if (busy) return;
  if (reading) return stopMonitor();
  if (!port) await connect();
  const device=port;
  await device.open({baudRate:Number($('baud').value)});
  reader=device.readable.getReader(); $('monitor').textContent='Stop monitor'; $('connect').disabled=true;
  reading=(async()=>{
    const decoder=new TextDecoder();
    try { while(true) {
      const {value,done}=await reader.read(); if(done) break;
      $('serial').textContent=($('serial').textContent+decoder.decode(value,{stream:true})).slice(-60000);
      $('serial').scrollTop=$('serial').scrollHeight;
    }} catch(e){log(e.message);} finally {
      reader.releaseLock();reader=null;
      try {await device.close();} finally {reading=null;$('monitor').textContent='Start monitor';$('connect').disabled=busy;}
    }
  })();
});
$('sendform').onsubmit=async e=>{
  e.preventDefault();
  try {
    if(!reader) throw Error('Start the serial monitor first.');
    const writer=port.writable.getWriter();
    try {await writer.write(new TextEncoder().encode($('message').value+'\n'));$('message').value='';}
    finally {writer.releaseLock();}
  } catch(err){log(err.message);}
};
async function flash(parts, expected) {
  await stopMonitor();
  const transport=new Transport(port);
  const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},write:log,writeLine:log}});
  try {
    await loader.main();
    const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
    if(expected && normalize(expected)!==normalize(loader.chip.CHIP_NAME)) throw Error('Firmware targets '+expected+' but the device is '+loader.chip.CHIP_NAME);
    await loader.writeFlash({fileArray:parts,flashSize:'keep',flashMode:'keep',flashFreq:'keep',eraseAll:false,compress:true,
      reportProgress:(i,w,t)=>state('Writing segment '+(i+1)+' · '+Math.round(w*100/t)+'%')});
    await loader.after('hard_reset');
  } finally {await transport.disconnect();}
}
function locked(fn) {
  return async ()=>{
    if(busy)return;busy=true;
    const buttons=['upload','verify','flashbin','connect','monitor'];
    buttons.forEach(id=>$(id).disabled=true);
    try {await fn();} finally {busy=false;buttons.forEach(id=>$(id).disabled=false);$('connect').disabled=!!reading;}
  };
}
action('flashbin',locked(async()=>{
  const f=$('bin').files[0], offset=$('offset').value.trim();
  if(!f?.size || !/^(0x[\da-f]+|\d+)$/i.test(offset) || Number(offset)%4096) throw Error('Choose a binary and enter its documented sector-aligned offset.');
  if(!port)await connect();
  if(!confirm('Flash '+f.name+' at '+offset+' on the selected device?'))return;
  await flash([{address:Number(offset),data:new Uint8Array(await f.arrayBuffer())}]);state('Upload complete');
}));
const bytes = str => Uint8Array.from(atob(str),c=>c.charCodeAt(0));
async function build(upload) {
  const repo=$('repo').value.trim(), token=$('token').value.trim();
  if(!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    $('settings').open=true;$('token').focus();throw Error('Enter the repository and a GitHub token in settings.');
  }
  if(upload && !port) await connect();
  const project=JSON.stringify({files,board:$('board').value.trim(),libraries:$('libs').value.split('\n').map(x=>x.trim()).filter(Boolean)});
  if(new TextEncoder().encode(project).length>60000)throw Error('This sketch exceeds the 60 KB workflow input limit.');
  async function api(path,body) {
    const r=await fetch('https://api.github.com/repos/'+repo+path,{
      method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})
    });
    if (r.status === 404) {
      if (!path) throw Error('Repository '+repo+' was not found. Check owner/repository and token access.');
      if (path.endsWith('/dispatches')) {
        throw Error('GitHub could not start Compile ESP32 in '+repo+'. Check that .github/workflows/compile.yml is on the default branch and that Compile ESP32 appears under Actions.');
      }
      throw Error('GitHub could not find the build result at '+path+'. Check the linked Actions run.');
    }
    if(!r.ok)throw Error('GitHub '+r.status+' · '+((await r.json()).message||r.statusText));
    const text=await r.text();return text?JSON.parse(text):{};
  }
  $('artifacts').replaceChildren();$('out').textContent='';$('runlink').hidden=true;state('Starting GitHub build');
  const info=await api(''), ticket=crypto.randomUUID(), workflow='/actions/workflows/compile.yml';
  const dispatched=await api(workflow+'/dispatches',{ref:info.default_branch,inputs:{ticket,project}});
  let id=dispatched.workflow_run_id, finished=false;
  const deadline=Date.now()+55*60000;
  while(Date.now()<deadline) {
    await sleep(4500);
    if(!id) {
      const list=await api(workflow+'/runs?event=workflow_dispatch&per_page=100');
      id=list.workflow_runs.find(r=>r.display_title==='Workbench '+ticket)?.id;
      if(!id)continue;
    }
    const run=await api('/actions/runs/'+id);
    $('runlink').href=run.html_url;$('runlink').hidden=false;state('GitHub build · '+run.status);
    if(run.status==='completed'){
      if(run.conclusion!=='success')throw Error('Build service '+run.conclusion+'. Open View GitHub run for details.');
      finished=true;break;
    }
  }
  if(!finished)throw Error('Build timed out. Open the GitHub run for details.');
  const jobs=await api('/actions/runs/'+id+'/jobs');
  const step=jobs.jobs.flatMap(j=>j.steps||[]).find(s=>/^Result [\da-f]{40}$/.test(s.name));
  if(!step)throw Error('The workflow returned no build result.');
  const blob=await api('/git/blobs/'+step.name.slice(7));
  const result=JSON.parse(new TextDecoder().decode(bytes(blob.content)));
  if(result.error)throw Error(result.error);
  log(result.log);state('Verified');
  const parts=[];
  $('artifacts').replaceChildren();
  for(const s of result.segments) {
    const stream=new Blob([bytes(s.data)]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=new Uint8Array(await new Response(stream).arrayBuffer());
    parts.push({address:s.address,data});
    const button=document.createElement('button');
    const name='firmware-0x'+s.address.toString(16)+'.bin';
    button.textContent=name;
    button.onclick=()=>{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    $('artifacts').append(button);
  }
  if(upload) {
    await flash(parts,result.chip);state('Upload complete');log('Board reset. Open Serial monitor to see sketch output.');
  }
}
action('verify',locked(()=>build(false)));
action('upload',locked(()=>build(true)));
