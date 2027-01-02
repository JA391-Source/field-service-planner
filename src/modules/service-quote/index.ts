import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Content-Type':'application/json'};
serve(async req=>{if(req.method==='OPTIONS')return new Response('ok',{headers});try{
 const auth=req.headers.get('Authorization');if(!auth)return new Response(JSON.stringify({error:'Authentication required'}),{status:401,headers});
 const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}}});
 const {data:{user},error}=await sb.auth.getUser();if(error||!user)return new Response(JSON.stringify({error:'Unauthorized'}),{status:401,headers});
 const {data:profile}=await sb.from('profiles').select('role').eq('id',user.id).single();if(!['admin','manager'].includes(profile?.role))return new Response(JSON.stringify({error:'Forbidden'}),{status:403,headers});
 const body=await req.json();if(!body.destination?.city||!body.destination?.country)return new Response(JSON.stringify({error:'Destination required'}),{status:400,headers});
 // Provider contract: POST JSON {origin,destination,currency} -> {quotes:[{category,amount,currency,source,checkedAt}]}.
 const endpoint=Deno.env.get('SQ_PRICE_PROVIDER_URL');const token=Deno.env.get('SQ_PRICE_PROVIDER_TOKEN');
 if(!endpoint||!token)return new Response(JSON.stringify({quotes:[],message:'Consulta indisponível: configure um fornecedor autorizado. Nenhum preço foi estimado.'}),{headers});
 const url=new URL(endpoint);if(url.protocol!=='https:')throw Error('Provider must use HTTPS');
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({origin:body.origin,destination:body.destination,currency:body.currency})});if(!response.ok)throw Error('Provider unavailable');
 const result=await response.json();const categories=['airfare','food','hotel','transfer','car','tolls','fuel'];const quotes=(Array.isArray(result.quotes)?result.quotes:[]).filter((q:Record<string,unknown>)=>categories.includes(String(q.category))&&Number.isFinite(Number(q.amount))&&Number(q.amount)>=0&&typeof q.source==='string'&&typeof q.checkedAt==='string'&&q.currency===body.currency);
 return new Response(JSON.stringify({quotes}),{headers});
 }catch(e){return new Response(JSON.stringify({error:String(e)}),{status:502,headers})}});
