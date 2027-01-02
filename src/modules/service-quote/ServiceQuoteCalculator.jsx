import React, { useEffect, useMemo, useState } from 'react';
import GeoFields from './GeoFields.jsx';

const serviceRows = [
  ['travelWeek', 'Viagens (semana)'],
  ['travelWeekend', 'Viagens (FDS)'],
  ['serviceWeek', 'Dias Assist. Técnica (semana)'],
  ['serviceWeekend', 'Dias Assist. Técnica (FDS)'],
];
const expenseRows = [
  ['airfare', 'Passagem aérea'], ['food', 'Alimentação'],
  ['hotel', 'Hospedagem'], ['transfer', 'Traslado aeroporto'],
  ['car', 'Aluguel de carro'], ['tolls', 'Pedágios'], ['fuel', 'Combustível'],
];
const initial = rows => Object.fromEntries(rows.map(([key]) => [key, { qty: 0, rate: 0 }]));
const number = value => Math.max(0, Number(String(value).replace(',', '.')) || 0);
const percent = value => Math.min(100, number(value));
const sum = rows => Object.values(rows).reduce((total, item) => total + number(item.qty) * number(item.rate), 0);

export default function ServiceQuoteCalculator({ supabase, profile, onTotals }) {
  const [services, setServices] = useState(() => initial(serviceRows));
  const [expenses, setExpenses] = useState(() => initial(expenseRows));
  const [country, setCountry] = useState('Brasil');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [origin, setOrigin] = useState('Valinhos');
  const [originIata, setOriginIata] = useState('');
  const [destinationIata, setDestinationIata] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [travelers, setTravelers] = useState(1);
  const [rooms, setRooms] = useState(1);
  const [foundQuotes, setFoundQuotes] = useState([]);
  const [notices, setNotices] = useState([]);
  const [currency, setCurrency] = useState('BRL');
  const [tax, setTax] = useState(0);
  const [taxBasis, setTaxBasis] = useState('expenses');
  const [additional, setAdditional] = useState(20);
  const [additionalBasis, setAdditionalBasis] = useState('after');
  const [discount, setDiscount] = useState(0);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const totals = useMemo(() => {
    const service = sum(services);
    const expense = sum(expenses);
    const taxable = taxBasis === 'services' ? service : taxBasis === 'all' ? service + expense : expense;
    const taxAmount = taxable * tax / 100;
    const expenseWithTax = expense + taxAmount;
    const additionalBase = additionalBasis === 'services' ? service
      : additionalBasis === 'all' ? service + expenseWithTax
      : additionalBasis === 'before' ? expense : expenseWithTax;
    const extra = additionalBase * additional / 100;
    const subtotal = service + expenseWithTax + extra;
    const discountAmount = subtotal * discount / 100;
    return { service, expense, taxAmount, expenseWithTax, extra, subtotal, discountAmount, final: subtotal - discountAmount };
  }, [services, expenses, tax, taxBasis, additional, additionalBasis, discount]);

  useEffect(() => { if (typeof onTotals === 'function') onTotals({ ...totals, currency, discountPercent: discount }); }, [totals, currency, discount, onTotals]);
  const money = value => `${currency} ${number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const update = (setter, key, field, value) => setter(previous => ({
    ...previous, [key]: { ...previous[key], [field]: number(value) },
  }));

  async function searchPrices() {
    if (!state.trim() || !city.trim()) { setMessage('Informe estado e cidade.'); return; }
    if (!supabase?.functions?.invoke) { setMessage('Supabase não configurado.'); return; }
    setLoading(true);
    setFoundQuotes([]);
    setNotices([]);
    setMessage('Consultando fornecedores...');
    try {
      const { data, error } = await supabase.functions.invoke('service-quote-prices', {
        body: { origin: { country: 'Brasil', city: origin }, destination: { country, state, city }, currency, originIata, destinationIata, departureDate, returnDate, travelers, rooms },
      });
      if (error) throw error;
      const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
      if (!quotes.length) { setMessage(data?.message || 'Nenhum preço disponível. Informe valores manualmente.'); return; }
      const accepted = quotes.filter(q => expenseRows.some(([key]) => key === q.category)
        && q.currency === currency && Number.isFinite(Number(q.amount)) && Number(q.amount) >= 0
        && q.source && q.checkedAt);
      setFoundQuotes(accepted);
      setNotices(Array.isArray(data?.notices) ? data.notices : []);
      setMessage(accepted.length ? 'Selecione Aplicar para usar uma referência. Valores atuais preservados até a seleção.' : 'Nenhuma cotação válida para a moeda selecionada.');
    } catch (error) { setMessage(`Pesquisa indisponível: ${error.message}`); }
    finally { setLoading(false); }
  }

  function table(rows, values, setter) {
    return <div className="sqtable">
      <table style={{ width: '100%', minWidth: 760, tableLayout: 'fixed', borderCollapse: 'collapse' }}>
        <colgroup>
          <col style={{ width: '30%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <thead><tr>
          {['Descrição', 'Qtd', 'Valor unitário', 'Total'].map(title =>
            <th key={title} style={{ textAlign: 'center' }}>{title}</th>)}
        </tr></thead>
        <tbody>{rows.map(([key, label]) => <tr key={key}>
          <td style={{ textAlign: 'left' }}>{label}</td>
          <td><input aria-label={`${label} quantidade`} type="number" min="0" step="1" value={values[key].qty}
            onChange={event => update(setter, key, 'qty', event.target.value)} /></td>
          <td><input aria-label={`${label} valor unitário`} type="number" min="0" step="0.01" value={values[key].rate}
            onChange={event => update(setter, key, 'rate', event.target.value)} /></td>
          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{money(values[key].qty * values[key].rate)}</td>
        </tr>)}</tbody>
      </table>
    </div>;
  }

  if (!['admin', 'manager'].includes(profile?.role)) return <p>Acesso não autorizado.</p>;
  return <section className="card">
    <h2>Service Quote | Calculadora</h2>
    <GeoFields country={country} setCountry={setCountry} state={state} setState={setState} city={city} setCity={setCity} />
    <div className="fields">
      <label>Origem do técnico<input value={origin} onChange={event => setOrigin(event.target.value)} /></label>
      <label>Moeda<input value={currency} onChange={event => setCurrency(event.target.value.toUpperCase())} /></label>
    </div>
    <div className="fields">
      <label>Aeroporto origem (IATA)<input maxLength="3" placeholder="VCP" value={originIata} onChange={e => setOriginIata(e.target.value.toUpperCase())} /></label>
      <label>Aeroporto destino (IATA)<input maxLength="3" placeholder="POA" value={destinationIata} onChange={e => setDestinationIata(e.target.value.toUpperCase())} /></label>
      <label>Ida / check-in<input type="date" value={departureDate} onChange={e => setDepartureDate(e.target.value)} /></label>
      <label>Retorno / check-out<input type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} /></label>
      <label>Passageiros<input type="number" min="1" max="9" value={travelers} onChange={e => setTravelers(Math.min(9, Math.max(1, number(e.target.value))))} /></label>
      <label>Quartos<input type="number" min="1" max="9" value={rooms} onChange={e => setRooms(Math.min(9, Math.max(1, number(e.target.value))))} /></label>
    </div>
    <button type="button" disabled={loading} onClick={searchPrices}>Pesquisar preços na internet</button>
    <p role="status">{message}</p>
    {notices.length > 0 && <ul>{notices.map((n, i) => <li key={i}>{n}</li>)}</ul>}
    {foundQuotes.length > 0 && <div className="editor"><h3>Referências encontradas</h3>
      {foundQuotes.map((q, i) => <div className="row" key={`${q.category}-${i}`}>
        <div><strong>{expenseRows.find(([key]) => key === q.category)?.[1]}</strong><br />
          {money(q.amount)} ({q.unit || 'referência'})<br />
          <small>{q.source} | {q.checkedAt} | {q.reference}</small></div>
        <button type="button" onClick={() => setExpenses(old => ({...old, [q.category]: {qty: 1, rate: Number(q.amount)}}))}>Aplicar</button>
      </div>)}
    </div>}
    <h3>Deslocamento e serviço</h3>
    {table(serviceRows, services, setServices)}
    <h3>Despesas</h3>
    {table(expenseRows, expenses, setExpenses)}
    <div className="fields">
      <label>Impostos (%)<input type="number" min="0" max="100" step="0.01" value={tax} onChange={event => setTax(percent(event.target.value))} /></label>
      <label>Base dos impostos<select value={taxBasis} onChange={event => setTaxBasis(event.target.value)}>
        <option value="expenses">Despesas</option><option value="services">Serviços</option><option value="all">Serviços + despesas</option>
      </select></label>
      <label>Adicional comercial (%)<input type="number" min="0" max="100" step="0.01" value={additional} onChange={event => setAdditional(percent(event.target.value))} /></label>
      <label>Base do adicional<select value={additionalBasis} onChange={event => setAdditionalBasis(event.target.value)}>
        <option value="before">Despesas antes dos impostos</option><option value="after">Despesas com impostos</option>
        <option value="services">Serviços</option><option value="all">Serviços + despesas com impostos</option>
      </select></label>
      <label>Desconto (%)<input type="number" min="0" max="100" step="0.01" value={discount} onChange={event => setDiscount(percent(event.target.value))} /></label>
    </div>
    <div className="metrics">
      <article><b>{money(totals.service)}</b>Serviços</article>
      <article><b>{money(totals.expense)}</b>Despesas sem impostos</article>
      <article><b>{money(totals.taxAmount)}</b>Impostos</article>
      <article><b>{money(totals.extra)}</b>Adicional comercial</article>
      <article><b>{money(totals.discountAmount)}</b>Desconto ({discount}%)</article>
      <article><b>{money(totals.final)}</b>Preço final</article>
    </div>
    <small>Simulação comercial: valide a incidência fiscal antes de emitir a proposta. Pesquisa online requer Edge Function e fornecedor autorizado.</small>
  </section>;
}
