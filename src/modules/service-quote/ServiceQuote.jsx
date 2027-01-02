import React,{useState} from 'react';
import QuoteManagement from './QuoteManagement.jsx';
import ServiceQuoteCalculator from './ServiceQuoteCalculator.jsx';

// Integração Rev13: mantém as três abas e evita renderizar a calculadora em outras telas.
export default function ServiceQuote({supabase,profile}){
 const allowed=['admin','manager'].includes(profile?.role);
 const [tab,setTab]=useState('calculator');
 const [commercial,setCommercial]=useState({currency:'BRL',services:0,expensesTaxed:0,additional:0,discountAmount:0,final:0});
 const [client,setClient]=useState(''),[country,setCountry]=useState('Brasil'),[state,setState]=useState(''),[city,setCity]=useState('');
 const [description,setDescription]=useState('Prestação de serviço técnico'),[quoteNo,setQuoteNo]=useState('');
 const [issued,setIssued]=useState(new Date().toISOString().slice(0,10)),[valid,setValid]=useState(''),[notice,setNotice]=useState('');
 const money=n=>`${commercial.currency} ${Number(n||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function printQuote(){const w=window.open('','_blank');if(!w){setNotice('Permita pop-ups para imprimir.');return}
 const details=[['Serviços e deslocamentos',commercial.services],['Despesas comerciais (com impostos)',commercial.expensesTaxed],['Adicional comercial',commercial.additional],['Desconto',-commercial.discountAmount],['TOTAL',commercial.final]];
 w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Cotação ${esc(quoteNo)}</title><style>body{font:14px Arial;color:#14233a;margin:28px}h1{color:#185cc6}.page{break-after:page;min-height:85vh}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aab6c8;padding:10px;text-align:left}@media print{button{display:none}}</style></head><body><div class="page"><h1>JBT Marel | Cotação de serviços</h1><p>Número: ${esc(quoteNo||'A definir')} | Emissão: ${esc(issued)} | Validade: ${esc(valid||'A definir')}</p><p><b>Cliente:</b> ${esc(client)} | <b>Local:</b> ${esc(city)}, ${esc(state)}, ${esc(country)}</p><h2>Escopo</h2><p>${esc(description).replace(/\n/g,'<br>')}</p><table>${details.map(([label,value])=>`<tr><th>${esc(label)}</th><td>${esc(money(value))}</td></tr>`).join('')}</table></div><div class="page"><h1>Política de serviços</h1><p>Inserir política vigente aprovada pela entidade legal antes do envio.</p></div><div class="page"><h1>Condições comerciais</h1><p>Condições de pagamento e dados bancários devem ser validados por entidade legal.</p><p>Assinatura: _____________________ Data: __________</p></div><button onclick="window.print()">Imprimir / Salvar PDF</button></body></html>`);w.document.close();}
 if(!allowed)return <section className="card">Acesso não autorizado.</section>;
 return <section className="card"><h2>Service Quote</h2><div className="group" style={{margin:'15px 0'}}>
 <button type="button" className={tab==='manage'?'':'secondary'} onClick={()=>setTab('manage')}>Nova cotação / Histórico</button>
 <button type="button" className={tab==='calculator'?'':'secondary'} onClick={()=>setTab('calculator')}>Calculadora</button>
 <button type="button" className={tab==='preview'?'':'secondary'} onClick={()=>setTab('preview')}>Proposta comercial</button></div>
 {tab==='manage'&&<QuoteManagement supabase={supabase} profile={profile}/>}
 {tab==='calculator'&&<ServiceQuoteCalculator supabase={supabase} profile={profile} onTotals={setCommercial}/>}
 {tab==='preview'&&<div><p>Prévia comercial. Não inclui custos internos. Política e condições comerciais pendentes de aprovação.</p><div className="fields">
 <label>Cliente<input value={client} onChange={e=>setClient(e.target.value)}/></label><label>País<input value={country} onChange={e=>setCountry(e.target.value)}/></label><label>Estado<input value={state} onChange={e=>setState(e.target.value)}/></label><label>Cidade<input value={city} onChange={e=>setCity(e.target.value)}/></label>
 <label>Número da cotação<input value={quoteNo} onChange={e=>setQuoteNo(e.target.value)}/></label><label>Emissão<input type="date" value={issued} onChange={e=>setIssued(e.target.value)}/></label><label>Validade<input type="date" value={valid} onChange={e=>setValid(e.target.value)}/></label></div>
 <label>Escopo<textarea rows="5" style={{width:'100%'}} value={description} onChange={e=>setDescription(e.target.value)}/></label>
 <div className="metrics"><article><b>{money(commercial.services)}</b>Serviços</article><article><b>{money(commercial.discountAmount)}</b>Desconto</article><article><b>{money(commercial.final)}</b>Preço final</article></div>
 <button type="button" onClick={printQuote}>Imprimir / Salvar PDF</button>{notice&&<p role="status">{notice}</p>}</div>}
 </section>;
}
