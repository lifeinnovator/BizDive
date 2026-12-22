import 'server-only';

// The caller owns authorization, the atomic reservation and reconciliation.
// This factory is not an activation switch and makes no request until invoked.
export function productionAccountTransport(apiKey: string, send: typeof fetch) {
  if (!apiKey || /[\r\n]/.test(apiKey) || typeof send !== 'function') throw Error('TRANSPORT_UNAVAILABLE');
  return async (outbound: Request): Promise<Response> => {
    const endpoint = 'https://api.openai.com/v1/responses';
    if (outbound.url !== endpoint || outbound.method !== 'POST' || outbound.redirect !== 'error' ||
        outbound.headers.get('content-type') !== 'application/json' || outbound.headers.has('authorization'))
      throw Error('INVALID_PROVIDER_REQUEST');
    const body = await outbound.text();
    if (Buffer.byteLength(body, 'utf8') > 32000) throw Error('INVALID_PROVIDER_REQUEST');
    let value: Record<string, unknown>, input: Record<string, unknown>;
    try {
      value = JSON.parse(body);
      input = JSON.parse(String(value.input));
    } catch { throw Error('INVALID_PROVIDER_REQUEST'); }
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).sort().join(',') !== 'background,input,instructions,max_output_tokens,model,reasoning,service_tier,store,text,tools' ||
        value.model !== 'gpt-6.2-sol' || value.store !== false || value.background !== false ||
        value.service_tier !== 'default' || value.max_output_tokens !== 6000 ||
        !Array.isArray(value.tools) || value.tools.length !== 0 ||
        !input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).sort().join(',') !== 'request,selected' ||
        typeof input.request !== 'string' || !input.request.trim() || input.request.length > 4000 ||
        !input.selected || typeof input.selected !== 'object' || Array.isArray(input.selected) ||
        Object.entries(input.selected).some(([key, item]) => !['topic','phase','buyer','revenue','sector'].includes(key) || typeof item !== 'string' || item.length > 80))
      throw Error('INVALID_PROVIDER_REQUEST');
    const signal = AbortSignal.any([outbound.signal, AbortSignal.timeout(60000)]);
    return send(endpoint, { method:'POST', headers:{'content-type':'application/json',authorization:`Bearer ${apiKey}`},
      body, signal, redirect:'error', cache:'no-store' });
  };
}
