import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {parseEnv} from 'node:util'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const config = parseEnv(readFileSync('../../.env','utf8'))
const mode=process.argv[2] || 'check'
const required=['ELEVENLABS_API_KEY','ELEVENLABS_VOICE_ID','GEMINI_API_KEY']
const missing=required.filter(k=>!config[k]?.trim())
const voice=config.ELEVENLABS_VOICE_ID
const headers={'xi-api-key':config.ELEVENLABS_API_KEY}
const api='https://api.elevenlabs.io'
async function request(url,headers,body){
 const response=await fetch(url,{method:body?'POST':'GET',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(90000)})
 if(!response.ok){
  const error=await response.json().catch(()=>({}))
  const code=error.detail?.status||error.error?.status||error.detail?.code
  const reason=/^[a-z_]{3,48}$/i.test(code||'')?code:'unknown'
  const scope=error.detail?.message?.match(/\b(?:voices_read|text_to_speech|user_read)\b/)?.[0]
  throw Error('HTTP '+response.status+' from '+new URL(url).hostname+' — '+reason+(scope?' '+scope:''))
 }
 return response.json()
}
async function list(){
 let next,found=[]
 do{
  const params=new URLSearchParams({category:'premade',page_size:'100'})
  if(next)params.set('next_page_token',next)
  const page=await request(api+'/v2/voices?'+params,headers)
  found.push(...page.voices.filter(v=>/\bindia(n)?\b|en[-_]in\b/i.test(JSON.stringify([v.labels,v.name,v.description]))))
  next=page.has_more && page.next_page_token
 }while(next)
 console.table(found.map(v=>({name:v.name,accent:v.labels?.accent,id:v.voice_id})))
 if(!found.length)console.log('No tagged Indian voice found. Check premade voice previews in My Voices.')
}
function save(name,data){writeFileSync(name,JSON.stringify(data,null,2))}
async function run(){
 if(mode==='check')return console.log(missing.length?'Missing '+missing.join(', '):'All three settings present. No API calls made.')
 if(mode==='voices'&&config.ELEVENLABS_API_KEY)return list()
 if(!['script','render'].includes(mode))throw Error('Use check, voices (needs ElevenLabs key), script or render.')
 if(mode==='script'&&!config.GEMINI_API_KEY)throw Error('Missing GEMINI_API_KEY')
 mkdirSync('output',{recursive:true})
 const script='output/script.json'
 if(mode==='script'){
  if(existsSync(script))return console.log('Reusing '+script)
  const prompt=`Write an English Excel tutorial for a beginner in India. Return a JSON array of exactly 11 short spoken lines in order, each 4 to 11 words, at most 65 characters, no markdown. 1 Ask about making headers bold repeatedly. 2 Introduce a VBA macro. 3 Windows desktop Excel Alt F11. 4 Insert then Module and type three lines. 5 Sub names the macro BoldHeaders. 6 Range targets A1 through C1. 7 Font.Bold equals True makes text bold. 8 End Sub finishes macro. 9 Click inside macro and press F5. 10 Only three headers become bold. 11 Values stay unchanged. No further claims.`
  const result=await request('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(config.GEMINI_MODEL)+':generateContent',{'x-goog-api-key':config.GEMINI_API_KEY},{contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}})
  save(script,JSON.parse(result.candidates[0].content.parts.map(p=>p.text).join('')))
  return console.log('Review output/script.json before render.')
 }
 if(!voice||!config.ELEVENLABS_API_KEY)throw Error('Set the ElevenLabs voice ID and API key first.')
 const lines=JSON.parse(readFileSync(script))
 if(!Array.isArray(lines)||lines.length!==11||lines.some(s=>typeof s!=='string'||!s.trim()||s.length>70||s.includes('\n')))throw Error('Expected 11 short lines in script.json.')
 const spoken=lines.map(s=>s.replace('Alt + F11','Alt F eleven').replace('VBA','V B A')
   .replace('BoldHeaders','Bold Headers').replace('A1 through C1','A one through C one')
   .replace('Font.Bold','Font dot Bold').replace('F5','F five'))
 const text=spoken.join('\n')
 const body={text,model_id:config.ELEVENLABS_MODEL_ID,language_code:'en',voice_settings:{stability:0.7,similarity_boost:0.8}}
 const key=createHash('sha256').update(JSON.stringify([voice,body])).digest('hex')
 const cached='output/'+key+'.json'
 if(!existsSync(cached))save(cached,await request(api+'/v1/text-to-speech/'+encodeURIComponent(voice)+'/with-timestamps',headers,body))
 const result=JSON.parse(readFileSync(cached))
 const a=result.alignment
 if(a?.characters.join('')!==text)throw Error('Unexpected alignment. Inspect cached response before rendering.')
 let pos=0
 const starts=spoken.map(s=>{const start=a.character_start_times_seconds[pos];pos+=s.length+1;return start})
 save('output/timing.json',{lines,starts,end:a.character_end_times_seconds.at(-1)+0.55})
 writeFileSync('output/voice.mp3',Buffer.from(result.audio_base64,'base64'))
 const r=spawnSync('python3',['render.py'],{stdio:'inherit'})
 if(r.status!==0)throw Error('Render failed. Audio is cached.')
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
