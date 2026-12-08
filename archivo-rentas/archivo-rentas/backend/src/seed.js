'use strict';
/**
 * Carga datos de ejemplo (marcados con ejemplo=1 para poder borrarlos desde el sistema).
 *   npm run seed          -> solo si la base está vacía
 *   npm run seed:reset    -> borra TODO y vuelve a cargar los ejemplos
 */
const crypto = require('crypto');
const { db, tx } = require('./db');

const reset = process.argv.includes('--reset');
const uid = () => crypto.randomUUID();
const ago = (d, h = 0) => new Date(Date.now() - d * 86400000 - h * 3600000).toISOString();

const count = db.prepare('SELECT COUNT(*) AS c FROM expedientes').get().c
  + db.prepare('SELECT COUNT(*) AS c FROM usuarios').get().c;
if (count && !reset) {
  console.log('La base ya tiene datos. Usa "npm run seed:reset" para reemplazarlos.');
  process.exit(0);
}

tx(() => {
  if (reset) for (const t of ['historial', 'tickets', 'expedientes', 'usuarios']) db.exec(`DELETE FROM ${t}`);

  const U = {};
  [['Rosa Quispe Mamani', 'jefatura'], ['Luis Huamán Ccori', 'archivo'], ['Carmen Flores Ayala', 'atencion']]
    .forEach(([nombre, rol]) => {
      U[rol] = { id: uid(), nombre };
      db.prepare('INSERT INTO usuarios (id,nombre,rol,activo,creado,ejemplo) VALUES (?,?,?,1,?,1)')
        .run(U[rol].id, nombre, rol, ago(60));
    });

  // [nro, contribuyente, codigo, tributo, periodo, folios, ubicacion, estado, prestadoA, diasPrestado]
  const E = [
    ['EXP-2026-0001', 'Quispe Rojas, María Elena', '000457', 'predial', '2026', 42, 'B-3-0457', 'archivo', '', 0],
    ['EXP-2026-0002', 'Inversiones Santa Cruz S.A.C.', '001203', 'licencias', '2026', 88, 'A-1-1203', 'prestado', 'Gerencia de Fiscalización', 12],
    ['EXP-2026-0003', 'Huamán Torres, Pedro', '000981', 'vehicular', '2025', 17, 'C-2-0981', 'archivo', '', 0],
    ['EXP-2026-0004', 'Transportes El Sol E.I.R.L.', '002340', 'arbitrios', '2026', 64, 'B-1-2340', 'prestado', 'Oficina de Cobranza', 3],
    ['EXP-2026-0005', 'Ccahuana Ríos, Julia', '000112', 'alcabala', '2026', 9, 'D-4-0112', 'archivo', '', 0],
    ['EXP-2026-0006', 'Bodega Los Andes', '001877', 'licencias', '2025', 31, '', 'archivo', '', 0],
    ['EXP-2026-0007', 'Mendoza Salas, Ricardo', '000635', 'predial', '2025', 0, 'B-3-0635', 'archivo', '', 0],
    ['EXP-2026-0008', 'Agroexport Ica S.R.L.', '002901', 'arbitrios', '2026', 120, 'A-2-2901', 'prestado', 'Asesoría Legal', 9],
    ['EXP-2026-0009', 'Ramos Paredes, Teodora', '000298', 'vehicular', '2026', 22, 'C-2-0298', 'archivo', '', 0],
    ['EXP-2026-0010', 'García Lozano, Hugo', '000774', 'alcabala', '2025', 14, 'D-1-0774', 'archivo', '', 0]
  ];
  const X = {};
  E.forEach((e, i) => {
    const id = uid(); X[e[0]] = { id, nroExp: e[0] };
    db.prepare(`INSERT INTO expedientes (id,nroExp,contribuyente,codigo,tributo,periodo,folios,ubicacion,estado,prestadoA,prestadoDesde,creado,actualizado,ejemplo)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`)
      .run(id, e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9] ? ago(e[9]) : '', ago(50 - i), ago(e[9] || 5));
  });

  const H = (fecha, accion, exp, usuario, detalle) =>
    db.prepare('INSERT INTO historial (id,fecha,accion,expId,expRef,usuario,usuarioId,detalle,ejemplo) VALUES (?,?,?,?,?,?,?,?,1)')
      .run(uid(), fecha, accion, exp ? exp.id : '', exp ? exp.nroExp : '', usuario.nombre, usuario.id, detalle);

  E.forEach((e, i) => H(ago(50 - i), 'Expediente registrado', X[e[0]], U.archivo, `Alta en el archivo. ${e[5]} folios. Ubicación ${e[6] || 'sin asignar'}`));
  E.filter((e) => e[7] === 'prestado').forEach((e) =>
    H(ago(e[9]), 'Préstamo', X[e[0]], U.archivo, `Prestado a ${e[8]}`));

  const T = [
    ['T-A1B2C', 'prestamo', 'EXP-2026-0005', 'Carmen Flores Ayala', 'normal', 'Para atender reclamo del contribuyente', 'abierto', 5],
    ['T-D3E4F', 'falta_documento', 'EXP-2026-0006', 'Rosa Quispe Mamani', 'alta', 'Falta copia de la licencia anterior', 'abierto', 1],
    ['T-G5H6J', 'foliacion', 'EXP-2026-0007', 'Luis Huamán Ccori', 'normal', 'Expediente sin folios, requiere foliar', 'en_proceso', 2],
    ['T-K7L8M', 'devolucion', 'EXP-2026-0004', 'Oficina de Cobranza', 'urgente', 'Se necesita de vuelta para audiencia', 'abierto', 0],
    ['T-N9P0Q', 'ubicacion', 'EXP-2026-0006', 'Carmen Flores Ayala', 'normal', 'Asignar estante y folder', 'cerrado', 8]
  ];
  T.forEach((t) => {
    const e = X[t[2]];
    db.prepare(`INSERT INTO tickets (id,codigo,tipo,expId,expRef,solicitante,prioridad,detalle,estado,creado,actualizado,cerradoEn,atendidoPor,creadoPor,ejemplo)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`)
      .run(uid(), t[0], t[1], e.id, e.nroExp, t[3], t[4], t[5], t[6], ago(t[7]), ago(t[7]),
        t[6] === 'cerrado' ? ago(t[7] - 1) : '', t[6] === 'abierto' ? '' : U.archivo.nombre, U.atencion.nombre);
    H(ago(t[7]), 'Ticket creado', e, U.atencion, `${t[0]} · ${t[1]} · solicita ${t[3]}`);
  });
});

console.log('Datos de ejemplo cargados: 3 usuarios, 10 expedientes, 5 tickets.');
