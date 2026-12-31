import React, { useEffect, useState } from 'react';

/** Phase 1: isolated dashboard. Never query cost or margin tables from customer-facing components. */
export default function ServiceQuote({ supabase, profile, onBack }) {
  const allowed = ['admin', 'manager'].includes(profile?.role);
  const [quotes, setQuotes] = useState([]);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ from: '', to: '', status: 'all', country: 'all' });
  useEffect(() => {
    if (!allowed || !supabase) return;
    let cancelled = false;
    supabase.from('service_quotes').select('id,quote_number,issued_on,valid_until,status,country,currency,commercial_total,created_at').order('created_at', { ascending: false }).then(({data,error}) => {
      if (cancelled) return;
      if (error) setError(error.message);
      else {setError('');setQuotes(data || []);}
    });
    return () => { cancelled = true; };
  }, [allowed, supabase]);
  if (!allowed) return <section className="card"><h2>Acesso não autorizado</h2><button onClick={onBack}>Voltar</button></section>;
  const countries = [...new Set(quotes.map(q => q.country).filter(Boolean))].sort();
  const list = quotes.filter(q => (!filters.from || q.issued_on >= filters.from) && (!filters.to || q.issued_on <= filters.to) && (filters.status === 'all' || q.status === filters.status) && (filters.country === 'all' || q.country === filters.country));
  const total = list.reduce((n,q) => n + Number(q.commercial_total || 0), 0);
  const approved = list.filter(q => ['approved','sent','accepted'].includes(q.status));
  const approvedTotal = approved.reduce((n,q) => n + Number(q.commercial_total || 0), 0);
  const accepted = list.filter(q => q.status === 'accepted').length;
  const sent = list.filter(q => ['sent','accepted','rejected'].includes(q.status)).length;
  const pending = list.filter(q => q.status === 'pending_approval').length;
  const expired = list.filter(q => q.status === 'expired' || (q.valid_until && q.valid_until < new Date().toISOString().slice(0,10) && !['accepted','rejected','cancelled'].includes(q.status))).length;
  const money = value => Number(value).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const statuses = ['draft','pending_approval','approved','sent','accepted','rejected','expired','cancelled'];
  return <section className="card"><div className="toolbar"><h2>Service Quote | Dashboard</h2><button className="secondary" onClick={onBack}>Voltar ao Planner</button></div>
    <p>Fase 1: estrutura e indicadores iniciais. Cadastro, calculadora, margem e PDF serão disponibilizados nas próximas fases.</p>
    {error && <div role="alert" className="error">{error}</div>}
    <div className="fields">
      <label>De<input type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label>
      <label>Até<input type="date" value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label>
      <label>Status<select value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="all">Todos</option>{statuses.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
      <label>País<select value={filters.country} onChange={e=>setFilters({...filters,country:e.target.value})}><option value="all">Todos</option>{countries.map(c=><option key={c}>{c}</option>)}</select></label>
    </div>
    <div className="metrics"><article><b>{list.length}</b>Cotações</article><article><b>{money(total)}</b>Valor cotado (soma nominal, moedas mistas)</article><article><b>{money(approvedTotal)}</b>Aprovadas / enviadas / aceitas (moedas mistas)</article><article><b>{pending}</b>Pendentes</article><article><b>{expired}</b>Expiradas</article><article><b>{sent ? (accepted/sent*100).toFixed(1) : '0'}%</b>Conversão (aceitas / decididas ou enviadas)</article></div>
    <h3>Histórico inicial</h3>{list.length === 0 ? <p>Nenhuma cotação cadastrada.</p> : list.map(q=><div className="row" key={q.id}><b>{q.quote_number}</b><span>{q.country} · {q.currency} {money(q.commercial_total || 0)} · {q.status}</span></div>)}
    <small>Indicadores financeiros por moeda serão segregados antes da entrada em produção. Margem e custos não são calculados nesta fase.</small>
  </section>;
}
