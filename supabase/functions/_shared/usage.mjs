// Prices are USD per million tokens, configured explicitly for the chosen model.
export function cost(usage,prices){
 const a=usage?.input_tokens,b=usage?.output_tokens,c=usage?.input_tokens_details?.cached_tokens??0
 if(![a,b,c].every(n=>Number.isSafeInteger(n)&&n>=0)||c>a)return {usd:null}
 const rates=[prices.input,prices.output,prices.cached??prices.input]
 const priced=rates.every(v=>typeof v==='string'&&v.trim()!==''&&Number.isFinite(+v)&&+v>=0)
 return {input_tokens:a,cached_tokens:c,output_tokens:b,
  usd:priced?Number((((a-c)*rates[0]+b*rates[1]+c*rates[2])/1e6).toFixed(9)):null}
}
export async function meter(db,module,model,prices,call){
 const id=crypto.randomUUID()
 const table=()=>db.from('wa_bus_usage')
 if((await table().insert({request_id:id,module,model})).error)throw Error('usage')
 let result
 try{
  result=await call()
  return result
 }finally{
  const record={status:result?String(result.status):'sin_respuesta',...cost(result?.body?.usage,prices)}
  // A lost acknowledgement leaves a visible unpriced row. Never repeat an AI call just to log it.
  try{await table().update(record).eq('request_id',id)}catch{}
 }
}
