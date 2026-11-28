import type { ToolRunAccumulator } from './tools.ts';
import { planQuestion } from './questionPlan.ts';
export type ProspectIntent = {kind:'prioritise'} | {kind:'status';company:string} | {kind:'routes';category:string};
export function prospectIntent(question:string,hasFilters=false,previousQuestion=''):ProspectIntent|null {
 if(hasFilters)return null;
 const q=question.trim().replace(/[?!.]+$/,'');
 if(/\b(create|assign|update|delete|move|log|record|confirm|schedule|send)\b/i.test(q))return null;
 if(/^(?:which prospects should we pursue first|which prospects should we prioritise|which prospects should we prioritize)$/i.test(q))return {kind:'prioritise'};
 if (/^who should we prioriti[sz]e for outreach$/i.test(q))return {kind:'prioritise'};
 const alternate=q.match(/^what is ([\w .&()-]{1,80}) worth and is it in (?:our|the) pipeline$/i);
 if(alternate)return {kind:'status',company:alternate[1].trim()};
 const status=q.match(/^is ([\w .&()-]{1,80}) in (?:our|the) pipeline,? and what is it worth$/i);
 if(status)return {kind:'status',company:status[1].trim()};
 const routes=q.match(/^which ([\w -]{1,50}) prospects have (?:a )?verified routes?(?: to them)?$/i);
 if(routes)return {kind:'routes',category:routes[1].trim()};
 if(planQuestion(q,previousQuestion).task==='prospects' && /\b(potential|promising|focus|pursue|prioriti[sz]e|recommend|approach|outreach|first|best|next|them|those)\b/i.test(q))return {kind:'prioritise'};
 return null;
}
const cell=(v:unknown)=>String(v??'—').split('|').join(String.fromCharCode(92)+'|').replace(/[\r\n]/g,' ');
type Read=(name:string,args:Record<string,unknown>)=>Promise<Record<string,unknown>>;
export async function answerProspects(intent:ProspectIntent,read:Read,acc:ToolRunAccumulator):Promise<string>{
 const filters=intent.kind==='prioritise'?{action:'Pursue now'}:intent.kind==='status'?{company:intent.company}:{category:intent.category,verified_route:true};
 const register=await read('get_register',{kind:'prospects',filters});
 const rows=register.rows as Record<string,unknown>[]|undefined;
 if(register.available!==true||!rows)throw new Error('The visible prospect research register is unavailable.');
 const lines=['Prospect research targets — separate from operational pipeline, signed commitments and cash forecasts. A verifiable route is not an introduction.'];
 if(intent.kind==='prioritise')lines.push('Cash-oriented research targets use the stored priority order, which combines attractiveness and access. Research face value is in ₹ lakh. Expected cash needs deal terms and a probability of closing. Neither is established for these targets.');
 if(intent.kind==='prioritise' && rows.length){
  const track=(row:Record<string,unknown>)=>String(row.value_track??row.track??'').trim().toLowerCase();
  const rankedCash=rows.filter(row=>track(row)==='cash');
  const cash=rankedCash.slice(0,5);
  const partners=rows.filter(row=>/in.kind|partner/i.test(track(row)));
  const unclassified=rows.filter(row=>!track(row));
  lines.push('', '| Rank | Cash research target | Cash potential | Strategic fit | Evidence strength | Time to close | Execution feasibility |','|---:|---|---|---|---|---|---|');
  for(const [index,row] of cash.entries()){
   const range=row.cash_potential_lakh??row.face_value_range_lakh_NOT_FORECAST;
   const evidence=row.evidence?cell(row.evidence)+' (external research)':'Evidence unavailable';
   const feasibility=[row.route_class&&`${cell(row.route_class)} route`,row.approach&&cell(row.approach)].filter(Boolean).join('. ')||'Route and approach unavailable';
   lines.push(`| ${index+1} | ${cell(row.company)} | ${cell(range??'Unavailable')} face value; ${cell(row.cash_likelihood??'cash likelihood unavailable')} | ${cell(row.fit_inference??'Fit unavailable')} | ${evidence} | No observed close time | ${feasibility} |`);
  }
  if(cash.length<5)lines.push('Fewer than five eligible cash research targets are visible in the returned register.');
  if(rankedCash.length>5)lines.push('Other cash targets marked Pursue now: '+rankedCash.slice(5).map(row=>cell(row.company)).join(', ')+'.');
  if(partners.length)lines.push('', 'In-kind or partner track: '+partners.map(row=>cell(row.company)).join(', ')+'. The research treats these as partnership opportunities.');
  if(unclassified.length)lines.push('Research targets with no documented value track: '+unclassified.map(row=>cell(row.company)).join(', ')+'.');
 }
 if(intent.kind==='status'){
  const opportunities=await read('list_records',{kind:'opportunities',filters:{search:intent.company},limit:25});
  const sponsors=await read('list_records',{kind:'sponsors',filters:{search:intent.company},limit:25});
  if(!Array.isArray(opportunities.rows)||!Array.isArray(sponsors.rows))throw new Error('Operational lookup returned no readable result.');
  lines.push(opportunities.rows.length||sponsors.rows.length?'Matching operational records were returned; inspect their stages and scope below.':'No matching opportunities or sponsors were returned for the selected edition. This does not establish a signed value or cash forecast.');
 }
 if(intent.kind==='status' && rows[0]) lines.push(cell(intent.company)+' research fields (source units, not a forecast): '+Object.entries(rows[0]).filter(([key])=>/cash|value|potential|currency|unit/i.test(key)).slice(0,5).map(([key,v])=>cell(key)+': '+cell(v)).join('; '));
 if(intent.kind==='routes'&&rows.length)lines.push('Matching researched prospects: '+rows.slice(0,5).map(row=>cell(row.company??row.company_name??row.brand??row.sponsor)).join(', ')+'. Verify the named contact before treating a route as an introduction.');
 if(!rows.length)lines.push('No matching research prospects were returned.');
 lines.push('', '[market_research.prospect_register]');
 await read('search_knowledge',{query:intent.kind==='routes'?'prospect verified route introductions attractiveness accessibility':intent.kind==='status'?intent.company+' prospect research target face value forecast introductions':'prospect prioritisation pursue now attractiveness accessibility cash in kind introductions'});
 if(intent.kind==='prioritise')await read('search_knowledge',{query:'prospect research target status face value not pipeline forecast introductions'});
 const seen=new Set<string>();
 const notes=acc.citations.filter(c=>c.type==='knowledge'&&!c.history&&!seen.has(c.id)&&Boolean(seen.add(c.id)));
 if(notes.some(n=>/none has (?:a )?(?:confirmed )?introduction|no (?:confirmed |actual |committed )?introductions?|0 committed introductions/i.test(String(n.text??''))))lines.push('In the cited research snapshot, no confirmed introductions were recorded.');
 if(notes.length){lines.push('','Source notes:');for(const note of notes)lines.push('> ['+cell(note.id)+'] '+cell(note.text));}
 else lines.push('Supporting strategy notes were not retrieved; introduction status and forecast assumptions require source review.');
 return lines.join('\n');
}
