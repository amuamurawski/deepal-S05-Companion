/* Compile the supplied Costs HTML locally; its demo data/handlers are never run. */
const fs=require('fs'),path=require('path'),postcss=require('postcss'),tailwind=require('tailwindcss');
// Write only when the bytes differ, so an unchanged output keeps its timestamp. A missing file is created; other read errors are thrown.
const writeIfChanged=(file,text)=>{const next=Buffer.from(text,'utf8');let current=null;try{current=fs.readFileSync(file);}catch(error){if(error.code!=='ENOENT')throw error;}if(!current||!current.equals(next))fs.writeFileSync(file,next);};
const base=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(base,'source/cost-design.html'),'utf8').replace(/\r\n?/g,'\n'),body=source.match(/<body\b[^>]*>([\s\S]*?)<script>/i)[1];
// Fallbacks come from the one colour source, so this page cannot keep a private palette.
const TOK=JSON.parse(fs.readFileSync(path.join(base,'source/colour-tokens.json'),'utf8'))
const t=(n)=>TOK[n].join(' ');
const color=(role,fallback)=>`rgb(var(--cost-${role}, ${fallback}) / <alpha-value>)`;
const config={corePlugins:{preflight:false},content:[{raw:source,extension:'html'}],theme:{extend:{colors:{emerald:{300:color('ac',t('ok')),400:color('ok',t('ok')),500:color('ok',t('ok'))},yellow:{400:color('warn',t('warn'))},rose:{400:color('bad',t('bad'))},blue:{400:color('info',t('info'))},accent:{emerald:color('ac',t('ok')),yellow:color('warn',t('warn')),rose:color('bad',t('bad')),blue:color('info',t('info'))}}}}};
const custom=source.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\bbody\s*\{/g,'.supplied-costs {').replace(/font-family:\s*'[^']+'[^;]*;/g,'font-family:inherit;');
postcss([tailwind(config)]).process('@tailwind components;@tailwind utilities;\n'+custom,{from:undefined}).then(result=>{
 const tree=postcss.parse(result.css),colors={'#121316':'var(--primary-background-color)','#1b1d20':'var(--card-background-color)','#222428':'color-mix(in srgb,var(--card-background-color) 93%,#fff)','#32353b':'var(--divider-color)','#2d3036':'var(--divider-color)','#2d3138':'var(--divider-color)','#9ca3af':'var(--secondary-text-color)','#f3f4f6':'var(--primary-text-color)','#e5e7eb':'var(--primary-text-color)','#34d399':'rgb(var(--cost-ac, '+t('ok')+'))','#38bdf8':'rgb(var(--cost-info, '+t('info')+'))'};
 tree.walkDecls(decl=>{for(const [hex,value]of Object.entries(colors))decl.value=decl.value.replaceAll(hex,value);decl.value=decl.value.replace(/rgba\(52,\s*211,\s*153,\s*([\d.]+)\)/g,'rgb(var(--cost-ac, '+t('ok')+') / $1)');});
 require('./design-theme.cjs')(tree,{'18 19 22':{bg:'color-mix(in srgb,var(--card-background-color) 90%,#000)',line:'var(--divider-color)'},'27 29 32':{bg:'var(--card-background-color)'},'34 36 40':{bg:'color-mix(in srgb,var(--primary-text-color) 6%,var(--card-background-color))'},'45 48 54':{bg:'color-mix(in srgb,var(--primary-text-color) 10%,var(--card-background-color))',line:'var(--divider-color)'},'42 45 51':{line:'var(--divider-color)'},'50 53 59':{line:'var(--divider-color)'}});
 /* Tailwind writes its palette utilities as rgb() triples, so the hex table cannot see them. Point every remaining
    palette colour at the token that owns its meaning; only the neutral black scrim stays a literal. */
 const palette=[
  [/rgb\(245 158 11( \/ (?:var\([^)]*\)|[\d.]+))?\)/g,(m,a)=>`rgb(var(--cost-warn, ${t('warn')})${a||''})`],
  [/rgb\(234 179 8( \/ (?:var\([^)]*\)|[\d.]+))?\)/g,(m,a)=>`rgb(var(--cost-warn, ${t('warn')})${a||''})`],
  [/rgb\(56 189 248( \/ (?:var\([^)]*\)|[\d.]+))?\)/g,(m,a)=>`rgb(var(--cost-info, ${t('info')})${a||''})`],
  [/rgb\(2 6 23 \/ var\(--tw-text-opacity, 1\)\)/g,'var(--cp-ink)'],
  [/rgb\(2 6 23 \/ 0\.8\)/g,'rgb(0 0 0 / 0.8)'],
  [/rgb\(243 244 246 \/ var\(--tw-text-opacity, 1\)\)/g,'var(--primary-text-color)'],
  [/rgb\(229 231 235 \/ var\(--tw-text-opacity, 1\)\)/g,'var(--primary-text-color)'],
  [/rgb\(209 213 219 \/ var\(--tw-text-opacity, 1\)\)/g,'var(--primary-text-color)'],
  [/rgb\(156 163 175 \/ var\(--tw-text-opacity, 1\)\)/g,'var(--cp-muted-text, var(--secondary-text-color))'],
  [/rgb\(107 114 128 \/ var\(--tw-text-opacity, 1\)\)/g,'var(--cp-muted-text, var(--secondary-text-color))'],
  [/rgb\(107 114 128 \/ var\(--tw-border-opacity, 1\)\)/g,'var(--divider-color)'],
 ];
 tree.walkDecls(decl=>{for(const [pattern,replacement] of palette)decl.value=decl.value.replace(pattern,replacement);});
 /* coloured text is mixed toward the theme text colour by the panel's scheme tokens (companion-panel.js), like the hand-written panel rules */
 tree.walkDecls('color',decl=>{const role=decl.value.match(/var\(--cost-(ok|warn|bad|info|ac)\b/)?.[1];if(role)decl.value=`color-mix(in srgb,${decl.value} var(--cp-${role==='ac'?'accent':'ink'}-keep,100%),var(--primary-text-color,currentColor))`;});
 tree.walkRules(rule=>{if(rule.parent.type==='atrule'&&/keyframes/.test(rule.parent.name))return;rule.selectors=rule.selectors.map(selector=>selector.startsWith('.supplied-costs')?selector:'.supplied-costs '+selector);});
 writeIfChanged(path.join(base,'custom_components/deepal_companion/frontend/cost-design.js'),'/* Generated from source/cost-design.html. */\nexport const costHtml='+JSON.stringify(body)+';\nexport const costCss='+JSON.stringify(tree.toString())+';\n');
 console.log('Supplied Costs HTML compiled without runtime fonts or CDNs.');
}).catch(error=>{console.error(error);process.exitCode=1;});
