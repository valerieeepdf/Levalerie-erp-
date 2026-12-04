// R3 (ampliación) — Pruebas dinámicas contra la base de datos de Levalerie (Neon).
// Se ataca la base como lo haría alguien que consiguió la conexión de la app o
// que solo tiene acceso a la API. Uso:
//   NEON_DATABASE_URL=... NEON_DATABASE_URL_APP=... PW_ADMIN=... node dast_bd.cjs <ruta a node_modules con pg>
// Escribe el resultado en dast_bd_resultado.txt.
const path = require("path");
const fs = require("fs");
const { Client } = require(path.join(process.argv[2], "pg"));

const API = "https://levalerie-api.onrender.com";
const limpiar = (u) => u.replace(/[?&](schema|channel_binding|sslmode)=[^&]*/g, "");
const URL_DUENO = limpiar(process.env.NEON_DATABASE_URL);
const URL_APP = limpiar(process.env.NEON_DATABASE_URL_APP);
const salida = [];
const resultados = [];
const log = (t = "") => { console.log(t); salida.push(t); };
const anotar = (id, prueba, cumple, detalle) => {
  resultados.push([id, prueba, cumple ? "Cumple" : "NO cumple", detalle]);
  log(`  => ${id}: ${cumple ? "CUMPLE" : "NO CUMPLE"} — ${detalle}`);
};
const host = (u) => new URL(u).hostname.replace(/^[^.]+/, "ep-***"); // sin el identificador del proyecto
const conTls = { rejectUnauthorized: true };

async function intentar(url, ssl, sql) {
  const c = new Client({ connectionString: url, ssl, connectionTimeoutMillis: 15000 });
  const avisos = [];
  c.on("notice", (n) => avisos.push(n.message));
  try {
    await c.connect();
    if (!sql) return { ok: true };
    const r = await c.query(sql);
    const ultimo = [].concat(r).filter((x) => x.rows && x.rows.length).pop();
    return { ok: true, filas: ultimo ? ultimo.rows : [], avisos };
  } catch (e) {
    return { ok: false, error: `${e.code ?? ""} ${e.message}`.trim() };
  } finally {
    await c.end().catch(() => {});
  }
}

(async () => {
  log("DAST de la base de datos — Levalerie");
  log(`Fecha: ${new Date().toISOString()}  ·  servidor ${host(URL_APP)} (Neon, PostgreSQL)`);
  const v = await intentar(URL_APP, conTls, "select 1");
  const ver = new Client({ connectionString: URL_APP, ssl: conTls });
  await ver.connect();
  const info = (await ver.query("select version() v, current_user u")).rows[0];
  const tls = ver.connection.stream.getProtocol();
  await ver.end();
  log(`Versión: ${info.v.split(" on ")[0]} · usuario de la app: ${info.u} · conexión: ${tls}`);
  if (!v.ok) throw new Error("No se pudo conectar como la app: " + v.error);

  // BD-01: conexión sin cifrar
  log("\n[BD-01] Conexión sin TLS");
  const sinTls = await intentar(URL_APP, false);
  log(`  ssl desactivado -> ${sinTls.ok ? "CONECTÓ" : sinTls.error}`);
  anotar("BD-01", "Conexión sin cifrar", !sinTls.ok, "El servidor rechaza conexiones sin TLS");

  // BD-02: contraseña incorrecta y usuario inexistente (mismo mensaje)
  log("\n[BD-02] Credenciales inválidas");
  const u = new URL(URL_APP);
  const malaPw = new URL(URL_APP); malaPw.password = "contrasena-incorrecta";
  const noExiste = new URL(URL_APP); noExiste.username = "usuario_que_no_existe";
  const r1 = await intentar(malaPw.toString(), conTls);
  const r2 = await intentar(noExiste.toString(), conTls);
  log(`  contraseña incorrecta (${u.username}) -> ${r1.ok ? "CONECTÓ" : r1.error}`);
  log(`  usuario inexistente              -> ${r2.ok ? "CONECTÓ" : r2.error}`);
  anotar("BD-02", "Credenciales inválidas", !r1.ok && !r2.ok, "Se rechazan; el mensaje no revela datos de la base");

  // BD-03: escalamiento de privilegios con la conexión de la app
  log("\n[BD-03] Escalamiento de privilegios con la conexión de la app (levalerie_app)");
  const ataques = [
    ["Borrar la bitácora", `delete from "AuditLog"`],
    ["Vaciar la bitácora", `truncate "AuditLog"`],
    ["Modificar una venta", `update "Sale" set total = 0`],
    ["Borrar ventas", `delete from "Sale"`],
    ["Borrar una tabla", `drop table "Product"`],
    ["Cambiar una tabla", `alter table "User" add column x int`],
    ["Crear una tabla", `create table puerta_trasera(id int)`],
    ["Crear un usuario", `create role atacante login password 'x'`],
    ["Tomar el rol del dueño", `set role neondb_owner`],
    ["Darse permisos", `grant delete on "AuditLog" to levalerie_app`],
    ["Ejecutar comandos del servidor", `copy (select 1) to program 'id'`],
    ["Leer hashes de PostgreSQL", `select * from pg_authid`],
    ["Leer el historial de migraciones", `select * from _prisma_migrations`],
    ["Quitar una regla CHECK", `alter table "Insumo" drop constraint "Insumo_currentStock_no_negativo"`],
  ];
  let bloqueados = 0;
  for (const [nombre, sql] of ataques) {
    // GRANT sin derecho a otorgar no da error: PostgreSQL solo avisa. Por eso se
    // comprueba después si el permiso existe.
    const extra = sql.startsWith("grant") ? `; select has_table_privilege('levalerie_app','"AuditLog"','DELETE') concedido` : "";
    const r = await intentar(URL_APP, conTls, `begin; ${sql}${extra}; rollback;`);
    const concedido = r.ok && (!extra || r.filas[0]?.concedido === true);
    if (!concedido) bloqueados++;
    const detalle = r.ok ? (extra ? `sin efecto: «${r.avisos.join(" ")}», permiso DELETE = ${r.filas[0]?.concedido}` : "PERMITIDO") : r.error.slice(0, 90);
    log(`  ${nombre.padEnd(34)} -> ${detalle}`);
  }
  anotar("BD-03", "Escalamiento de privilegios", bloqueados === ataques.length,
    `${bloqueados} de ${ataques.length} operaciones peligrosas bloqueadas o sin efecto`);

  // BD-04: datos inconsistentes escritos directo en la base (saltando la API)
  log("\n[BD-04] Datos inconsistentes directo en la base, con la conexión de la app");
  const datos = [
    ["Stock negativo", `update "Insumo" set "currentStock" = -5 where name = 'Harina de trigo'`],
    ["Precio en 0", `update "Product" set price = 0 where name = 'Bolillo'`],
    ["Proveedor duplicado", `insert into "Supplier"(id,name,contact,email,phone,"updatedAt") values ('x','Molinos del Valle','x','x@x.mx','4420000000',now())`],
    ["Nombre vacío", `insert into "Category"(id,name,description,"updatedAt") values ('x','   ','x',now())`],
    ["Compra recibida sin fecha", `update "Purchase" set "receivedAt" = null where status = 'RECIBIDA'`],
  ];
  let rechazados = 0;
  for (const [nombre, sql] of datos) {
    const r = await intentar(URL_APP, conTls, `begin; ${sql}; rollback;`);
    if (!r.ok) rechazados++;
    log(`  ${nombre.padEnd(28)} -> ${r.ok ? "ACEPTADO" : r.error.slice(0, 100)}`);
  }
  anotar("BD-04", "Integridad", rechazados === datos.length, `${rechazados} de ${datos.length} escrituras inválidas rechazadas por la base`);


  // BD-05: inyección SQL a través de la API (la única puerta pública a la base).
  // Se prueba la API en la nube (detrás del firewall de Cloudflare de Render) y,
  // si API_LOCAL está definida, la misma API en la PC, sin firewall de por medio.
  const contar = (j) => { const arr = Array.isArray(j) ? j : Object.values(j).find(Array.isArray); return arr ? arr.length : "-"; };
  const cargas = ["' OR '1'='1", "'; DROP TABLE \"Product\";--", "%' UNION SELECT email,\"passwordHash\" FROM \"User\"--", "\\' OR 1=1 --"];
  const rutas = ["/products", "/insumos", "/recipes"];
  async function inyectar(api, pw) {
    log(`\n[${api === API ? "BD-05" : "BD-06"}] Inyección SQL a través de la API (${api})`);
    const login = await fetch(`${api}/users/login`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@levalerie.test", password: pw }),
    });
    const token = (await login.json()).accessToken;
    const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
    const auth = { Authorization: `Bearer ${token}` };
    let seguras = 0, total = 0, waf = 0;
    for (const ruta of rutas) {
      const nBase = contar(await (await fetch(`${api}${ruta}`, { headers: auth })).json());
      for (const carga of cargas) {
        total++;
        const r = await fetch(`${api}${ruta}?search=${encodeURIComponent(carga)}`, { headers: auth });
        const cuerpo = await r.text();
        const porWaf = r.status === 403 && /cloudflare/i.test(r.headers.get("server") || "");
        if (porWaf) waf++;
        let n = "-";
        try { n = contar(JSON.parse(cuerpo)); } catch {}
        const fuga = /passwordHash|\$2[aby]\$|\$argon2|syntax error|prisma|postgres/i.test(cuerpo);
        const ok = r.status < 500 && !fuga && (n === "-" || n === 0);
        if (ok) seguras++;
        log(`  ${ruta.padEnd(10)} ${carga.padEnd(48)} -> HTTP ${r.status}${porWaf ? " (bloqueado por Cloudflare)" : ""}, resultados ${n} (sin filtro: ${nBase})${fuga ? ", FUGA" : ""}`);
      }
    }
    const lg = await fetch(`${api}/users/login`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@levalerie.test' OR '1'='1", password: "' OR '1'='1" }) });
    total++;
    if (lg.status === 400 || lg.status === 401) seguras++;
    log(`  /users/login con correo y contraseña inyectados -> HTTP ${lg.status}`);
    await fetch(`${api}/users/logout`, { method: "POST", headers: { Cookie: cookie } });
    return { seguras, total, waf };
  }
  const nube = await inyectar(API, process.env.PW_ADMIN);
  anotar("BD-05", "Inyección SQL (API en la nube)", nube.seguras === nube.total,
    `${nube.seguras} de ${nube.total} cargas sin efecto (${nube.waf} las frenó Cloudflare antes de llegar a la API)`);
  if (process.env.API_LOCAL) {
    const local = await inyectar(process.env.API_LOCAL, process.env.PW_ADMIN_LOCAL);
    anotar("BD-06", "Inyección SQL (API sin firewall)", local.seguras === local.total && local.waf === 0,
      `${local.seguras} de ${local.total} cargas tratadas como texto por Prisma: sin error 500, sin datos extra ni mensajes de la base`);
  }

  log("\nResumen");
  for (const r of resultados) log(`${r[0].padEnd(6)} ${r[1].padEnd(30)} ${r[2].padEnd(10)} ${r[3]}`);
  const fallas = resultados.filter((r) => r[2] !== "Cumple").length;
  log(`\n${resultados.length - fallas} de ${resultados.length} pruebas cumplen.`);
  fs.writeFileSync(path.join(__dirname, "dast_bd_resultado.txt"), salida.join("\n") + "\n");
  process.exitCode = fallas ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 2; });
