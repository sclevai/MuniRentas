'use strict';
/**
 * Rutas de la API (/api/...).
 * Reglas de negocio y permisos viven aquí; el frontend solo muestra datos.
 *
 * Identificación: no hay contraseñas. El frontend envía el header X-Usuario-Id con el
 * usuario elegido arriba a la derecha. Mientras no exista ningún usuario, se actúa
 * como "Sin identificar" con rol jefatura (para poder crear el primero).
 */
const express = require('express');
const crypto = require('crypto');
const { db, tx, clean } = require('./db');

const router = express.Router();

const TRIB = ['predial', 'arbitrios', 'alcabala', 'vehicular', 'licencias'];
const TIPOS = {
  prestamo: 'Préstamo', devolucion: 'Devolución', falta_documento: 'Falta documento',
  foliacion: 'Foliación', ubicacion: 'Ubicación', otro: 'Otro'
};
const PRIO = ['normal', 'alta', 'urgente'];
const ROLES = { archivo: 'Archivo', atencion: 'Atención', jefatura: 'Jefatura' };

/* ---------- utilidades ---------- */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const txt = (v, max = 300) => String(v == null ? '' : v).trim().slice(0, max);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const days = (iso) => {
  if (!iso) return 0;
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d < 0 ? 0 : d;
};
const dias = (n) => (n === 0 ? 'hoy' : n === 1 ? '1 día' : n + ' días');
const wrap = (fn) => (req, res, next) => {
  try { Promise.resolve(fn(req, res)).catch(next); } catch (e) { next(e); }
};

/* ---------- usuario que hace la petición ---------- */
router.use((req, _res, next) => {
  const total = db.prepare('SELECT COUNT(*) AS c FROM usuarios').get().c;
  if (!total) {
    req.actor = { id: '', nombre: 'Sin identificar', rol: 'jefatura' };
    return next();
  }
  const u = db.prepare('SELECT id, nombre, rol FROM usuarios WHERE id = ? AND activo = 1')
    .get(req.get('X-Usuario-Id') || '');
  req.actor = u ? { id: u.id, nombre: u.nombre, rol: u.rol } : null;
  next();
});

/** Exige un usuario activo con alguno de los roles indicados (sin roles = cualquiera). */
const need = (...roles) => (req, _res, next) => {
  if (!req.actor) return next(new HttpError(401, 'Elige un usuario activo para continuar.'));
  if (roles.length && !roles.includes(req.actor.rol)) {
    return next(new HttpError(403, 'Tu rol no permite realizar esta acción.'));
  }
  next();
};
const MANAGE = ['archivo', 'jefatura'];

/* ---------- historial ---------- */
function log(req, accion, exp, detalle) {
  db.prepare(`INSERT INTO historial (id, fecha, accion, expId, expRef, usuario, usuarioId, detalle)
              VALUES (?,?,?,?,?,?,?,?)`)
    .run(uid(), now(), accion, exp ? exp.id : '', exp ? exp.nroExp : '', req.actor.nombre, req.actor.id, detalle || '');
}

/* ---------- consultas ---------- */
const getExp = (id) => {
  const e = db.prepare('SELECT * FROM expedientes WHERE id = ?').get(id);
  if (!e) throw new HttpError(404, 'El expediente ya no existe.');
  return e;
};

/** Todo el estado en una sola llamada: el frontend la consulta cada pocos segundos. */
router.get('/snapshot', wrap((_req, res) => {
  const all = (sql) => db.prepare(sql).all().map(clean);
  res.json({
    expedientes: all('SELECT * FROM expedientes ORDER BY creado DESC'),
    tickets: all('SELECT * FROM tickets ORDER BY creado DESC'),
    historial: all('SELECT * FROM historial ORDER BY fecha DESC LIMIT 500'),
    usuarios: all('SELECT * FROM usuarios ORDER BY nombre')
  });
}));

/* ---------- expedientes ---------- */
function parseExp(b) {
  const d = {
    contribuyente: txt(b.contribuyente, 200),
    codigo: txt(b.codigo, 40),
    tributo: txt(b.tributo, 20),
    periodo: txt(b.periodo, 20),
    nroExp: txt(b.nroExp, 40),
    folios: Number.parseInt(b.folios, 10),
    ubicacion: txt(b.ubicacion, 60)
  };
  if (!d.contribuyente) throw new HttpError(400, 'Escribe el nombre del contribuyente.');
  if (!d.nroExp) throw new HttpError(400, 'Escribe el número de expediente.');
  if (!TRIB.includes(d.tributo)) throw new HttpError(400, 'Tributo no válido.');
  if (!Number.isInteger(d.folios) || d.folios < 0) throw new HttpError(400, 'Los folios deben ser un número entero.');
  return d;
}
const nroLibre = (nro, exceptId) =>
  !db.prepare('SELECT 1 FROM expedientes WHERE nroExp = ? AND id <> ?').get(nro, exceptId || '');

router.post('/expedientes', need(...MANAGE), wrap((req, res) => {
  const d = parseExp(req.body);
  if (!nroLibre(d.nroExp)) throw new HttpError(409, 'Ya existe un expediente con ese número.');
  const id = uid();
  tx(() => {
    db.prepare(`INSERT INTO expedientes (id,nroExp,contribuyente,codigo,tributo,periodo,folios,ubicacion,estado,creado,actualizado)
                VALUES (?,?,?,?,?,?,?,?, 'archivo', ?, ?)`)
      .run(id, d.nroExp, d.contribuyente, d.codigo, d.tributo, d.periodo, d.folios, d.ubicacion, now(), now());
    log(req, 'Expediente registrado', { id, nroExp: d.nroExp },
      `Alta en el archivo. ${d.folios} folios. Ubicación ${d.ubicacion || 'sin asignar'}`);
  });
  res.status(201).json(clean(getExp(id)));
}));

router.put('/expedientes/:id', need(...MANAGE), wrap((req, res) => {
  const old = getExp(req.params.id);
  const d = parseExp(req.body);
  if (!nroLibre(d.nroExp, old.id)) throw new HttpError(409, 'Ya existe un expediente con ese número.');
  tx(() => {
    db.prepare(`UPDATE expedientes SET nroExp=?, contribuyente=?, codigo=?, tributo=?, periodo=?, folios=?, ubicacion=?, actualizado=?
                WHERE id=?`)
      .run(d.nroExp, d.contribuyente, d.codigo, d.tributo, d.periodo, d.folios, d.ubicacion, now(), old.id);
    // Mantener el número visible en tickets si cambió
    if (old.nroExp !== d.nroExp) db.prepare('UPDATE tickets SET expRef=? WHERE expId=?').run(d.nroExp, old.id);
    let det = 'Datos actualizados';
    if (old.folios !== d.folios) det += `. Folios: ${old.folios} a ${d.folios}`;
    if (old.ubicacion !== d.ubicacion) det += `. Ubicación: ${old.ubicacion || 'sin asignar'} a ${d.ubicacion || 'sin asignar'}`;
    log(req, 'Expediente editado', { id: old.id, nroExp: d.nroExp }, det);
  });
  res.json(clean(getExp(old.id)));
}));

function prestarExp(req, e, a, nota) {
  if (e.estado === 'prestado') {
    throw new HttpError(409, `Ese expediente ya está prestado a ${e.prestadoA || 'otra persona'}.`);
  }
  db.prepare("UPDATE expedientes SET estado='prestado', prestadoA=?, prestadoDesde=?, actualizado=? WHERE id=?")
    .run(a, now(), now(), e.id);
  log(req, 'Préstamo', e, `Prestado a ${a}${nota ? '. ' + nota : ''}`);
}
function devolverExp(req, e) {
  if (e.estado !== 'prestado') return;
  db.prepare("UPDATE expedientes SET estado='archivo', prestadoA='', prestadoDesde='', actualizado=? WHERE id=?")
    .run(now(), e.id);
  log(req, 'Devolución', e, `Devuelto por ${e.prestadoA || 'sin dato'} tras ${dias(days(e.prestadoDesde))}`);
}

router.post('/expedientes/:id/prestar', need(...MANAGE), wrap((req, res) => {
  const a = txt(req.body.prestadoA, 120);
  if (!a) throw new HttpError(400, 'Escribe a quién se presta.');
  tx(() => prestarExp(req, getExp(req.params.id), a, txt(req.body.nota, 200)));
  res.json(clean(getExp(req.params.id)));
}));

router.post('/expedientes/:id/devolver', need(...MANAGE), wrap((req, res) => {
  tx(() => devolverExp(req, getExp(req.params.id)));
  res.json(clean(getExp(req.params.id)));
}));

/* ---------- tickets ---------- */
function nuevoCodigo() {
  for (let i = 0; i < 10; i++) {
    const c = 'T-' + crypto.randomBytes(4).toString('hex').slice(0, 5).toUpperCase();
    if (!db.prepare('SELECT 1 FROM tickets WHERE codigo = ?').get(c)) return c;
  }
  throw new HttpError(500, 'No se pudo generar el código del ticket.');
}

router.post('/tickets', need(), wrap((req, res) => {
  const b = req.body;
  const tipo = txt(b.tipo, 30), prioridad = txt(b.prioridad, 10) || 'normal';
  const sol = txt(b.solicitante, 120);
  if (!TIPOS[tipo]) throw new HttpError(400, 'Tipo de ticket no válido.');
  if (!PRIO.includes(prioridad)) throw new HttpError(400, 'Prioridad no válida.');
  if (!sol) throw new HttpError(400, 'Escribe quién solicita.');
  const e = getExp(txt(b.expId, 60));
  const t = { id: uid(), codigo: nuevoCodigo() };
  tx(() => {
    db.prepare(`INSERT INTO tickets (id,codigo,tipo,expId,expRef,solicitante,prioridad,detalle,estado,creado,actualizado,creadoPor)
                VALUES (?,?,?,?,?,?,?,?, 'abierto', ?, ?, ?)`)
      .run(t.id, t.codigo, tipo, e.id, e.nroExp, sol, prioridad, txt(b.detalle, 1000), now(), now(), req.actor.nombre);
    log(req, 'Ticket creado', e, `${t.codigo} · ${TIPOS[tipo]} · solicita ${sol}`);
  });
  res.status(201).json(clean(db.prepare('SELECT * FROM tickets WHERE id = ?').get(t.id)));
}));

router.post('/tickets/:id/accion', need(...MANAGE), wrap((req, res) => {
  const t = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!t) throw new HttpError(404, 'El ticket ya no existe.');
  if (t.estado === 'cerrado') throw new HttpError(409, 'Ese ticket ya está cerrado.');
  const acc = txt(req.body.accion, 20);
  const nombre = req.actor.nombre;
  const e = db.prepare('SELECT * FROM expedientes WHERE id = ?').get(t.expId);
  const upd = (estado, extra) =>
    db.prepare('UPDATE tickets SET estado=?, actualizado=?, atendidoPor=?, cerradoEn=? WHERE id=?')
      .run(estado, now(), nombre, extra ? now() : t.cerradoEn, t.id);

  tx(() => {
    if (acc === 'tomar') {
      upd('en_proceso');
      log(req, 'Ticket en proceso', e, `${t.codigo} atendido por ${nombre}`);
    } else if (acc === 'cerrar') {
      upd('cerrado', true);
      log(req, 'Ticket cerrado', e, `${t.codigo} cerrado por ${nombre}`);
    } else if (acc === 'entregar') {
      if (!e) throw new HttpError(404, 'El expediente ya no existe.');
      prestarExp(req, e, t.solicitante || 'Sin nombre', 'Ticket ' + t.codigo);
      upd('en_proceso');
    } else if (acc === 'devolver') {
      if (!e) throw new HttpError(404, 'El expediente ya no existe.');
      devolverExp(req, e);
      upd('cerrado', true);
      log(req, 'Ticket cerrado', e, `${t.codigo} cerrado por ${nombre}`);
    } else {
      throw new HttpError(400, 'Acción no válida.');
    }
  });
  res.json(clean(db.prepare('SELECT * FROM tickets WHERE id = ?').get(t.id)));
}));

/* ---------- usuarios ---------- */
router.post('/usuarios', need('jefatura'), wrap((req, res) => {
  const nombre = txt(req.body.nombre, 100), rol = txt(req.body.rol, 20);
  if (!nombre) throw new HttpError(400, 'Escribe el nombre.');
  if (!ROLES[rol]) throw new HttpError(400, 'Rol no válido.');
  const dup = db.prepare('SELECT nombre FROM usuarios').all().some((u) => norm(u.nombre) === norm(nombre));
  if (dup) throw new HttpError(409, 'Ya existe un usuario con ese nombre.');
  const id = uid();
  tx(() => {
    db.prepare('INSERT INTO usuarios (id,nombre,rol,activo,creado) VALUES (?,?,?,1,?)').run(id, nombre, rol, now());
    log(req, 'Usuario agregado', null, `${nombre} con rol ${ROLES[rol]}`);
  });
  res.status(201).json(clean(db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id)));
}));

router.patch('/usuarios/:id', need('jefatura'), wrap((req, res) => {
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.params.id);
  if (!u) throw new HttpError(404, 'El usuario ya no existe.');
  const activo = req.body.activo ? 1 : 0;
  if (!activo && u.rol === 'jefatura') {
    const otros = db.prepare("SELECT COUNT(*) AS c FROM usuarios WHERE rol='jefatura' AND activo=1 AND id<>?").get(u.id).c;
    if (!otros) throw new HttpError(409, 'Debe quedar al menos una Jefatura activa.');
  }
  db.prepare('UPDATE usuarios SET activo = ? WHERE id = ?').run(activo, u.id);
  res.json(clean(db.prepare('SELECT * FROM usuarios WHERE id = ?').get(u.id)));
}));

/* ---------- datos de ejemplo ---------- */
router.delete('/ejemplos', need('jefatura'), wrap((_req, res) => {
  tx(() => {
    for (const t of ['historial', 'tickets', 'expedientes', 'usuarios']) {
      db.prepare(`DELETE FROM ${t} WHERE ejemplo = 1`).run();
    }
  });
  res.status(204).end();
}));

/* ---------- reportes CSV ---------- */
const csvCell = (v) => {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita fórmulas al abrir en Excel
  return '"' + s.replace(/"/g, '""') + '"';
};
const toCsv = (cols, rows) =>
  '\uFEFF' + [cols.map((c) => csvCell(c[1])).join(',')]
    .concat(rows.map((r) => cols.map((c) => csvCell(r[c[0]])).join(','))).join('\r\n');

const EXPORTS = {
  expedientes: {
    sql: 'SELECT * FROM expedientes ORDER BY creado DESC',
    cols: [['nroExp', 'Expediente'], ['contribuyente', 'Contribuyente'], ['codigo', 'Código'], ['tributo', 'Tributo'],
      ['periodo', 'Periodo'], ['folios', 'Folios'], ['ubicacion', 'Ubicación'], ['estado', 'Estado'],
      ['prestadoA', 'Prestado a'], ['prestadoDesde', 'Prestado desde']]
  },
  tickets: {
    sql: 'SELECT * FROM tickets ORDER BY creado DESC',
    cols: [['codigo', 'Ticket'], ['tipo', 'Tipo'], ['expRef', 'Expediente'], ['solicitante', 'Solicitante'],
      ['prioridad', 'Prioridad'], ['estado', 'Estado'], ['detalle', 'Detalle'], ['creado', 'Creado'], ['cerradoEn', 'Cerrado']]
  },
  historial: {
    sql: 'SELECT * FROM historial ORDER BY fecha DESC',
    cols: [['fecha', 'Fecha'], ['accion', 'Acción'], ['expRef', 'Expediente'], ['usuario', 'Usuario'], ['detalle', 'Detalle']]
  }
};

router.get('/export/:tipo', need('jefatura'), wrap((req, res) => {
  const ex = EXPORTS[req.params.tipo];
  if (!ex) throw new HttpError(404, 'Reporte no encontrado.');
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${req.params.tipo}.csv"`);
  res.send(toCsv(ex.cols, db.prepare(ex.sql).all()));
}));

/* ---------- errores ---------- */
router.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && /UNIQUE/i.test(err.message || '')) return res.status(409).json({ error: 'Ese registro ya existe.' });
  if (err instanceof SyntaxError) return res.status(400).json({ error: 'Solicitud no válida.' });
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

module.exports = router;
