// Cliente HTTP mínimo para la API del backend.
window.api = (function () {
  var getActor = function () { return ''; };

  async function req(method, path, body) {
    var res = await fetch((window.API_BASE || '') + '/api' + path, {
      method: method,
      headers: { 'Content-Type': 'application/json', 'X-Usuario-Id': getActor() },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!res.ok) {
      var msg = '';
      try { msg = (await res.json()).error; } catch (e) { /* sin cuerpo JSON */ }
      var err = new Error(msg || 'Error ' + res.status);
      err.status = res.status;
      throw err;
    }
    return res;
  }
  async function json(method, path, body) {
    var res = await req(method, path, body);
    return res.status === 204 ? null : res.json();
  }

  return {
    setActor: function (fn) { getActor = fn; },
    get: function (p) { return json('GET', p); },
    post: function (p, b) { return json('POST', p, b || {}); },
    put: function (p, b) { return json('PUT', p, b || {}); },
    patch: function (p, b) { return json('PATCH', p, b || {}); },
    del: function (p) { return json('DELETE', p); },
    blob: async function (p) { return (await req('GET', p)).blob(); }
  };
})();
