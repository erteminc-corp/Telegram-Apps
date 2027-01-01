const fs=require('fs');const {chromium}=require('playwright');(async()=>{const T=JSON.parse(fs.readFileSync('/tmp/t/time.json'));const b64=f=>fs.readFileSync(f).toString('base64');const F='/home/user/Telegram-Apps/node_modules/@fontsource/oswald/files/oswald-latin-';
const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080}});fs.mkdirSync('/tmp/t/cards',{recursive:true});
const css=`<style>${[400,600].map(w=>`@font-face{font-family:O;font-weight:${w};src:url(data:font/woff2;base64,${b64(F+w+'-normal.woff2')})}`).join('')}*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;background:transparent;font-family:O;text-transform:uppercase;position:relative;color:#ece4d0}
.q{position:absolute;left:0;right:0;bottom:120px;text-align:center;font:600 64px/1.2 O;letter-spacing:.06em;text-shadow:0 3px 22px #000,0 0 5px #000c}
.a{position:absolute;left:0;right:0;bottom:84px;text-align:center}.a b{display:inline-block;font:600 108px/1 O;padding:20px 40px 24px;background:#d9541e;color:#fff6e4;transform:rotate(-2deg);letter-spacing:.01em;box-shadow:10px 10px 0 #0b0c0fcc}
.t{position:absolute;left:0;right:0;top:92px;text-align:center}.t h1{font:600 268px/1 O;letter-spacing:-.005em;color:#ece4d0;text-shadow:0 6px 40px #000a}.t h1 i{font-style:normal;color:#e8622a}
.s{position:absolute;left:0;right:0;top:392px;text-align:center;font:600 62px/1 O;letter-spacing:.2em;text-indent:.2em;text-shadow:0 3px 18px #000}
.m{position:absolute;left:56px;bottom:44px;font:400 26px/1.35 O;text-transform:none;color:#ece4d0;text-shadow:0 1px 6px #000;opacity:.9}.l{position:absolute;right:56px;bottom:46px;width:330px;filter:drop-shadow(0 2px 8px #000)}</style>`;
const shot=async(n,h)=>{await p.setContent(css+h);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(60);await p.screenshot({path:`/tmp/t/cards/${n}.png`,omitBackground:true})};
for(const s of T.segs)if(s.text)await shot(s.n,/street|wake/.test(s.n)?`<div class=q>${s.text}</div>`:`<div class=a><b>${s.text}</b></div>`);
await shot('title','<div class=t><h1>UNDEAD <i>RUSH</i></h1></div>');await shot('soon','<div class=s>Coming soon</div>');
await shot('foot',`<div class=m>Music: “Surf Shimmy” by Kevin MacLeod (incompetech.com), CC BY 4.0</div><img class=l src="data:image/png;base64,${b64('/tmp/t/logo-transparent.png')}">`);await b.close()})()
