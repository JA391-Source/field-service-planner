import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const iso = (x: unknown) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
const iata = (x: unknown) => typeof x === 'string' && /^[A-Z]{3}$/.test(x);
const money = (x: any) => Number(x?.units || 0) + Number(x?.nanos || 0) / 1e9;
const safe = (x: unknown) => String(x || '').slice(0, 120);

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const auth = req.headers.get('Authorization');
    if (!auth) return json({ error: 'Authentication required' }, 401);
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authError } = await sb.auth.getUser();
    if (authError || !user) return json({ error: 'Unauthorized' }, 401);
    const { data: profile, error: profileError } = await sb.from('profiles').select('role').eq('id', user.id).single();
    if (profileError || !['admin', 'manager'].includes(profile?.role)) return json({ error: 'Forbidden' }, 403);

    const body = await req.json();
    const currency = safe(body.currency || 'BRL').toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return json({ error: 'Invalid currency' }, 400);
    const origin = safe(body.origin?.city);
    const destination = safe(body.destination?.city);
    const originCountry = safe(body.origin?.country || 'Brasil');
    const destCountry = safe(body.destination?.country);
    const state = safe(body.destination?.state);
    if (!origin || !destination || !destCountry) return json({ error: 'Origin and destination required' }, 400);
    const departureDate = body.departureDate;
    const returnDate = body.returnDate;
    const adults = Math.min(9, Math.max(1, Number(body.travelers) || 1));
    const rooms = Math.min(9, Math.max(1, Number(body.rooms) || 1));
    const quotes: any[] = [];
    const notices: string[] = [];
    const checkedAt = new Date().toISOString();

    const amadeusKey = Deno.env.get('AMADEUS_CLIENT_ID');
    const amadeusSecret = Deno.env.get('AMADEUS_CLIENT_SECRET');
    const env = Deno.env.get('AMADEUS_ENV') === 'production' ? 'https://api.amadeus.com' : 'https://test.api.amadeus.com';
    const flightReady = iata(body.originIata) && iata(body.destinationIata) && iso(departureDate) && iso(returnDate) && returnDate >= departureDate;
    const hotelReady = iata(body.destinationIata) && iso(departureDate) && iso(returnDate) && returnDate > departureDate;
    if (amadeusKey && amadeusSecret && (flightReady || hotelReady)) {
      try {
        const tokenResp = await fetch(`${env}/v1/security/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: amadeusKey, client_secret: amadeusSecret }) });
        if (!tokenResp.ok) throw Error(`Amadeus OAuth ${tokenResp.status}`);
        const { access_token } = await tokenResp.json();
        const get = async (path: string) => {
          const response = await fetch(`${env}${path}`, { headers: { Authorization: `Bearer ${access_token}` } });
          if (!response.ok) throw Error(`Amadeus ${response.status}`);
          return response.json();
        };
        if (flightReady) {
          try {
            const params = new URLSearchParams({ originLocationCode: body.originIata, destinationLocationCode: body.destinationIata, departureDate, returnDate, adults: String(adults), currencyCode: currency, max: '10' });
            const flights = await get(`/v2/shopping/flight-offers?${params}`);
            const offers = (flights.data || []).map((x: any) => Number(x.price?.grandTotal)).filter((x: number) => Number.isFinite(x) && x >= 0);
            if (offers.length) quotes.push({ category: 'airfare', amount: Math.min(...offers), currency, source: 'Amadeus Flight Offers Search', checkedAt, unit: 'total da pesquisa', reference: 'Tarifa sujeita a disponibilidade' });
            else notices.push('Amadeus: sem voos para as datas informadas');
          } catch (e) { notices.push(`Voos: ${String(e)}`); }
        }
        if (hotelReady) {
          try {
            const hotels = await get(`/v1/reference-data/locations/hotels/by-city?cityCode=${body.destinationIata}`);
            const ids = (hotels.data || []).map((x: any) => x.hotelId).filter(Boolean).slice(0, 20);
            if (ids.length) {
              const params = new URLSearchParams({ hotelIds: ids.join(','), adults: String(adults), checkInDate: departureDate, checkOutDate: returnDate, currency, roomQuantity: String(rooms) });
              const offers = await get(`/v3/shopping/hotel-offers?${params}`);
              const amounts = (offers.data || []).flatMap((h: any) => (h.offers || []).map((o: any) => Number(o.price?.total))).filter((x: number) => Number.isFinite(x) && x >= 0);
              if (amounts.length) quotes.push({ category: 'hotel', amount: Math.min(...amounts), currency, source: 'Amadeus Hotel Search', checkedAt, unit: 'total da estadia', reference: 'Oferta sujeita a disponibilidade' });
              else notices.push('Amadeus: sem ofertas de hotel');
            } else notices.push('Amadeus: sem hotéis cadastrados na cidade IATA');
          } catch (e) { notices.push(`Hotéis: ${String(e)}`); }
        }
      } catch (e) { notices.push(`Amadeus indisponível: ${String(e)}`); }
    } else notices.push('Amadeus: informe códigos IATA, datas e configure credenciais');

    const mapsKey = Deno.env.get('GOOGLE_MAPS_API_KEY');
    if (mapsKey) {
      try {
        const route = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': mapsKey, 'X-Goog-FieldMask': 'routes.distanceMeters,routes.travelAdvisory.tollInfo' },
          body: JSON.stringify({ origin: { address: `${origin}, ${originCountry}` }, destination: { address: `${destination}, ${state}, ${destCountry}` }, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE', extraComputations: ['TOLLS'] })
        });
        if (!route.ok) throw Error(`Google Routes ${route.status}`);
        const data = await route.json();
        const first = data.routes?.[0];
        const toll = (first?.travelAdvisory?.tollInfo?.estimatedPrice || []).find((x: any) => x.currencyCode === currency);
        if (toll) quotes.push({ category: 'tolls', amount: money(toll), currency, source: 'Google Maps Routes API', checkedAt, unit: 'trajeto de ida', reference: 'Estimativa de pedágio' });
        else notices.push('Google Routes: sem valor de pedágio disponível para o trajeto/moeda');
        if (first?.distanceMeters) notices.push(`Distância rodoviária: ${(first.distanceMeters / 1000).toFixed(1)} km (não é preço de combustível)`);
      } catch (e) { notices.push(`Rotas: ${String(e)}`); }
    } else notices.push('Google Routes: chave não configurada');
    return json({ quotes, notices, checkedAt, message: quotes.length ? 'Referências disponíveis. Revise antes de aplicar.' : 'Nenhum preço consultado. ' + notices.join(' | ') });
  } catch (e) { return json({ error: 'Internal lookup error', detail: String(e) }, 500); }
});
