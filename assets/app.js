/* ══════════════════════════════════════════════════════════════════════════
   REVISOR ESENCIA — control de calidad de subtítulos de reels
   Desarrollado por Juan Pablo Villa con Claude (Anthropic)
   ──────────────────────────────────────────────────────────────────────────
   Todo ocurre en el navegador. Nada se sube a ningún servidor.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';

/* ═════════════════ 1 · UTILIDADES ═════════════════ */

const $  = (s, c) => (c || document).querySelector(s);
const $$ = (s, c) => Array.from((c || document).querySelectorAll(s));

const TIPOS = {
  ORT:   { nom: 'Ortografía',        corto: 'ORT'   },
  CTX:   { nom: 'Fuera de contexto', corto: 'CTX'   },
  ILE:   { nom: 'No se entiende',    corto: 'ILE'   },
  FALTA: { nom: 'Falta subtítulo',   corto: 'FALTA' },
  SYNC:  { nom: 'Desincronizado',    corto: 'SYNC'  },
  CLAVE: { nom: 'Palabra resaltada', corto: 'CLAVE' },
  OTRO:  { nom: 'Otro',              corto: 'OTRO'  }
};

/** Nombre visible del error: si es «Otro» y el revisor lo bautizó, manda su etiqueta. */
function etiquetaTipo(e) {
  if (e.tipo === 'OTRO' && e.tipoLibre) return e.tipoLibre;
  return (TIPOS[e.tipo] || TIPOS.OTRO).nom;
}
/** Etiqueta corta para la marca que va junto a la línea. */
function etiquetaCorta(e) {
  if (e.tipo === 'OTRO' && e.tipoLibre) {
    return e.tipoLibre.length > 9 ? e.tipoLibre.slice(0, 8).toUpperCase() + '…' : e.tipoLibre.toUpperCase();
  }
  return e.tipo;
}

const COLOR_ESTILO = {
  AUTORITAS:'#38b6ff', IMPULSO:'#38b6ff', VANGUARDIA:'#38b6ff',
  CRITERIO:'#38b6ff', MAGNETISMO:'#38b6ff',
  MAGNETISMO_CALIDO:'#ffbb38', RAIZ:'#ffbb38'
};

function toast(msg, clase) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast ' + (clase || '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('oculto'), 2800);
}

/** segundos → "1:23.4" (lo que ve el revisor) */
function tc(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const seg = s - m * 60;
  return m + ':' + (seg < 10 ? '0' : '') + seg.toFixed(1);
}
/** segundos → "00:01:23,400" (formato SRT, para el reporte del equipo) */
function tcLargo(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const h  = Math.floor(s / 3600);
  const m  = Math.floor((s % 3600) / 60);
  const sg = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  const p  = (n, l) => String(n).padStart(l || 2, '0');
  return `${p(h)}:${p(m)}:${p(sg)},${p(ms, 3)}`;
}
function tcCorto(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), sg = Math.floor(s % 60);
  return m + ':' + String(sg).padStart(2, '0');
}

/** quita tildes y baja a minúscula: para comparar palabras */
const sinTilde = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const norm     = t => sinTilde(String(t).toLowerCase()).replace(/[^a-z0-9ñü]/g, '');
const esc      = t => String(t == null ? '' : t)
                        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function idNuevo(p) { return (p || 'x') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function descargar(nombre, contenido, tipo) {
  const blob = new Blob([contenido], { type: (tipo || 'text/plain') + ';charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** saca el número de clip de un nombre de archivo: reel07.srt → 7 */
function numDeArchivo(nombre) {
  const base = nombre.replace(/\.[^.]+$/, '');
  let m = base.match(/(?:reel|clip|cap|c|r)[\s_\-.]*0*(\d{1,3})\b/i);
  if (m) return parseInt(m[1], 10);
  const nums = base.match(/\d{1,3}/g);
  if (nums && nums.length) return parseInt(nums[nums.length - 1], 10);
  return null;
}

function limpiarNombreArchivo(t) {
  return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
}

/* ═════════════════ 2 · ESTADO ═════════════════ */

const LS_SESION   = 'esencia_revisor_sesion_v1';
const LS_REGISTRO = 'esencia_revisor_registro_v1';

const S = {
  proyecto: null,      // { id, cliente, revisor, estilo, fecha, creado }
  clips: [],           // ver crearClip()
  errores: [],
  actual: 0,
  videos: {},          // num → { url, nombre }
  filtro: 'todos',
  busqueda: '',
  lineaRef: null,      // línea seleccionada como referencia de calibración
  modal: { abierto: false, editando: null, borrador: null }
};

const guardarSesion = (() => {
  let t = null;
  return function () {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!S.proyecto) return;
      try { localStorage.setItem(LS_SESION, JSON.stringify(serializar())); }
      catch (e) { console.warn('No se pudo autoguardar:', e); }
    }, 400);
  };
})();

function serializar() {
  return {
    formato: 'revisor-esencia-v1',
    proyecto: S.proyecto,
    actualizado: new Date().toISOString(),
    clips: S.clips.map(c => ({
      id: c.id, num: c.num, titulo: c.titulo, meta: c.meta,
      guion: c.guion, srtArchivo: c.srtArchivo, videoArchivo: c.videoArchivo,
      lineas: c.lineas.map(l => ({ i: l.i, inicio: l.inicio, fin: l.fin, texto: l.texto })),
      estado: c.estado, nota: c.nota, sync: c.sync,
      auditIgnorados: c.auditIgnorados
    })),
    errores: S.errores,
    resumen: resumen()
  };
}

function resumen() {
  const porTipo = {};
  S.errores.forEach(e => { porTipo[e.tipo] = (porTipo[e.tipo] || 0) + 1; });
  return {
    clips:      S.clips.length,
    aprobados:  S.clips.filter(c => c.estado === 'aprobado').length,
    conErrores: S.clips.filter(c => c.estado === 'rehacer').length,
    pendientes: S.clips.filter(c => !c.estado || c.estado === 'pendiente').length,
    errores:    S.errores.length,
    porTipo
  };
}

/* ═════════════════ 3 · PARSER DEL GUION (.docx / texto) ═════════════════ */

const RE_CLIP = /^CLIP\s*(\d{1,3})\s*[—–\-:.]?\s*(.*)$/i;
const RE_SECC = /^([A-Z])\)\s*(.+)$/;
const RE_NUM  = /^(\d{1,3})[.)]\s+(.*)$/;

/**
 * Convierte el texto plano del documento en clips.
 * Solo interesa el bloque "B) Orden final del vídeo": es el guion real del clip.
 */
function parsearGuion(textoPlano) {
  const lineas = textoPlano.split(/\r?\n/).map(l => l.replace(/\u00a0/g, ' ').trim());
  const clips = [];
  let actual = null, seccion = null;

  for (let i = 0; i < lineas.length; i++) {
    const L = lineas[i];
    if (!L) continue;

    const mClip = L.match(RE_CLIP);
    if (mClip) {
      actual = {
        num: parseInt(mClip[1], 10),
        titulo: (mClip[2] || '').trim() || ('Clip ' + mClip[1]),
        meta: '', guion: [], frasesCorte: [], descripcion: []
      };
      clips.push(actual);
      seccion = 'cabecera';
      continue;
    }
    if (!actual) continue;

    const mSecc = L.match(RE_SECC);
    if (mSecc) {
      const letra = mSecc[1].toUpperCase();
      const cuerpo = mSecc[2].toLowerCase();
      if (letra === 'B' || /orden final/.test(cuerpo))      seccion = 'guion';
      else if (letra === 'A' || /frases a cortar/.test(cuerpo)) seccion = 'cortes';
      else if (letra === 'C' || /^t[ií]tulo/.test(cuerpo))  seccion = 'titulo';
      else if (letra === 'D' || /descripci/.test(cuerpo))   seccion = 'descripcion';
      else seccion = 'otra';
      continue;
    }

    if (seccion === 'cabecera' && !actual.meta) { actual.meta = L; continue; }

    if (seccion === 'guion') {
      const mNum = L.match(RE_NUM);
      if (mNum) {
        actual.guion.push(mNum[2].trim());
      } else if (actual.guion.length && !/^[A-Z]\)/.test(L) && !/^#/.test(L)) {
        // continuación de la frase anterior (párrafo partido en el .docx)
        actual.guion[actual.guion.length - 1] += ' ' + L;
      }
      continue;
    }

    if (seccion === 'cortes') {
      const m = L.match(/^\[([\d:]+)\]\s*(.*)$/);
      if (m) actual.frasesCorte.push({ tc: m[1], texto: m[2].replace(/≈\s*corte aprox\.?/i, '').trim() });
      continue;
    }

    if (seccion === 'titulo' && L) { if (!actual.tituloLargo) actual.tituloLargo = L; continue; }
    if (seccion === 'descripcion') { actual.descripcion.push(L); continue; }
  }

  return clips.filter(c => c.guion.length > 0 || c.frasesCorte.length > 0);
}

function leerDocx(archivo) {
  return new Promise((resolve, reject) => {
    if (typeof mammoth === 'undefined') {
      reject(new Error('No se pudo cargar el lector de .docx. Revisa tu conexión o pega el texto a mano.'));
      return;
    }
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    fr.onload = () => {
      mammoth.extractRawText({ arrayBuffer: fr.result })
        .then(r => resolve(r.value))
        .catch(err => reject(new Error('El .docx no se pudo abrir: ' + err.message)));
    };
    fr.readAsArrayBuffer(archivo);
  });
}

/* ═════════════════ 4 · PARSER DE SUBTÍTULOS (.srt / .vtt) ═════════════════ */

function segDeTC(t) {
  const m = String(t).trim().match(/(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/);
  if (!m) return 0;
  const h = parseInt(m[1] || 0, 10), mi = parseInt(m[2], 10),
        s = parseInt(m[3], 10), ms = parseInt(String(m[4]).padEnd(3, '0'), 10);
  return h * 3600 + mi * 60 + s + ms / 1000;
}

function parsearSRT(texto) {
  const limpio = texto.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
                      .replace(/^WEBVTT.*$/m, '').trim();
  const bloques = limpio.split(/\n{2,}/);
  const lineas = [];
  bloques.forEach(b => {
    const ls = b.split('\n').filter(x => x.trim() !== '');
    if (!ls.length) return;
    let idx = 0;
    if (/^\d+$/.test(ls[0].trim())) idx = 1;
    const tiempo = ls[idx];
    if (!tiempo || !/-->/.test(tiempo)) return;
    const partes = tiempo.split('-->');
    const inicio = segDeTC(partes[0]);
    const fin    = segDeTC(partes[1]);
    const texto  = ls.slice(idx + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!texto) return;
    lineas.push({ i: lineas.length, inicio, fin: fin > inicio ? fin : inicio + 1.2, texto });
  });
  return lineas;
}

function leerTexto(archivo) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('No se pudo leer ' + archivo.name));
    fr.onload  = () => resolve(fr.result);
    fr.readAsText(archivo, 'utf-8');
  });
}

/* ═════════════════ 5 · AUDITORÍA AUTOMÁTICA ═════════════════ */

/* Errores de tilde que Whisper se come casi siempre.
   Solo se avisan; nunca se cambian solos. */
const TILDES = {
  tambien:'también', ademas:'además', asi:'así', aqui:'aquí', ahi:'ahí', alli:'allí',
  aca:'acá', alla:'allá', despues:'después', detras:'detrás', quiza:'quizá',
  jamas:'jamás', demas:'demás', ojala:'ojalá', ningun:'ningún', algun:'algún',
  estan:'están', estabamos:'estábamos', eramos:'éramos', habia:'había',
  habian:'habían', tenia:'tenía', tenian:'tenían', venia:'venía', decia:'decía',
  sabia:'sabía', podia:'podía', queria:'quería', hacia_:'hacía', seria:'sería',
  estara:'estará', sera:'será', ira:'irá', dara:'dará', vera:'verá',
  corazon:'corazón', razon:'razón', atencion:'atención', informacion:'información',
  situacion:'situación', profesion:'profesión', vocacion:'vocación', presion:'presión',
  decision:'decisión', opcion:'opción', relacion:'relación', emocion:'emoción',
  explicacion:'explicación', dedicacion:'dedicación', generacion:'generación',
  proteccion:'protección', gestion:'gestión', direccion:'dirección',
  construccion:'construcción', produccion:'producción', reunion:'reunión',
  cuestion:'cuestión', tension:'tensión', mision:'misión', vision:'visión',
  television:'televisión', condicion:'condición', tradicion:'tradición',
  posicion:'posición', edicion:'edición', formacion:'formación',
  organizacion:'organización', comunicacion:'comunicación', operacion:'operación',
  evaluacion:'evaluación', valoracion:'valoración', renovacion:'renovación',
  ampliacion:'ampliación', aplicacion:'aplicación', obligacion:'obligación',
  indemnizacion:'indemnización', facturacion:'facturación', especializacion:'especialización',
  reinvencion:'reinvención', consecuencia_:'consecuencia',
  numero:'número', ultimo:'último', ultima:'última', unico:'único', unica:'única',
  minimo:'mínimo', maximo:'máximo', practica:'práctica', practico:'práctico',
  logico:'lógico', tecnico:'técnico', publico:'público', politica:'política',
  economico:'económico', economica:'económica', analisis:'análisis',
  credito:'crédito', deposito:'depósito', capitulo:'capítulo', pagina:'página',
  medico:'médico', rapido:'rápido', dificil:'difícil', facil:'fácil',
  util:'útil', debil:'débil', movil:'móvil', arbol:'árbol', angel:'ángel',
  caracter:'carácter', imagen_:'imagen', margen_:'margen',
  compania:'compañía', energia:'energía', economia:'economía', garantia:'garantía',
  policia:'policía', dia:'día', dias:'días', frio:'frío', rio:'río',
  mio:'mío', tia:'tía', tio:'tío', papa_:'papá', mama:'mamá',
  jose:'José', maria_:'María', peru:'Perú', mexico:'México',
  osea:'o sea', aver:'a ver', enserio:'en serio', aveces:'a veces', porfa:'por favor'
};

/* Palabras que nunca deberían llevar el resalte de color: no sostienen la frase.
   Solo se usa cuando el .srt viene del pipeline ESENCIA (trae **asteriscos**). */
const NO_CLAVE = new Set(('el la los las un una unos unas lo le les de del al a en y e o u que qué como cómo con por para ' +
  'se su sus mi mis tu tus me te nos os es son era eran fue ser estar está están esto esta este ese esa eso aquel ' +
  'muy más mas ya no sí si cuando cuándo donde dónde porque pues todo toda todos todas hay ha he han has hemos había ' +
  'yo tú él ella ellos ellas nosotros usted ustedes desde hasta sobre entre sin tras ante bajo cada otro otra otros ' +
  'tan tanto también solo sólo aunque entonces bueno o sea así ahí allí aquí luego ahora antes después mismo misma ' +
  'algo alguien nada nadie cual cuál quien quién cuanto cuánto poco poca mucho mucha bien mal').split(/\s+/));

/** ¿El .srt viene del pipeline ESENCIA (con **palabra** marcada) o directo de Premiere? */
function origenDe(clip) {
  const con = (clip.lineas || []).filter(l => /\*\*[^*]+\*\*/.test(l.texto)).length;
  return con > 0 ? { tipo: 'pipeline', nom: 'pipeline ESENCIA', marcadas: con } : { tipo: 'premiere', nom: 'exportado de Premiere', marcadas: 0 };
}

/** parte un texto en palabras conservando el original */
function palabrasDe(txt) {
  const out = [];
  const limpio = String(txt).replace(/\*\*/g, '');
  const re = /[^\s]+/g;
  let m;
  while ((m = re.exec(limpio)) !== null) {
    const raw = m[0];
    const n = norm(raw);
    if (n) out.push({ raw, norm: n, pos: m.index });
  }
  return out;
}

/**
 * Compara el subtítulo con el guion aprobado (alineación por subsecuencia común).
 * Devuelve avisos con su segundo exacto.
 */
function auditar(clip) {
  const avisos = [];
  const lineas = clip.lineas || [];

  // palabras del SRT, con su línea de origen
  const sPal = [];
  lineas.forEach(l => {
    palabrasDe(l.texto).forEach(p => sPal.push({ raw: p.raw, norm: p.norm, linea: l.i }));
  });

  // ── A) comparación contra el guion ──────────────────────────────
  if (clip.guion && clip.guion.length && sPal.length) {
    const gPal = [];
    clip.guion.forEach((frase, gi) => {
      palabrasDe(frase).forEach(p => gPal.push({ raw: p.raw, norm: p.norm, frase: gi }));
    });

    const n = gPal.length, m = sPal.length;
    if (n && m && n * m < 900000) {
      // LCS
      const dp = [];
      for (let i = 0; i <= n; i++) dp.push(new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          dp[i][j] = (gPal[i].norm === sPal[j].norm)
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      // recorrido
      const ops = [];
      let i = 0, j = 0;
      while (i < n && j < m) {
        if (gPal[i].norm === sPal[j].norm) { ops.push({ t: 'ok', g: i, s: j }); i++; j++; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: 'falta', g: i }); i++; }
        else { ops.push({ t: 'sobra', s: j }); j++; }
      }
      while (i < n) { ops.push({ t: 'falta', g: i }); i++; }
      while (j < m) { ops.push({ t: 'sobra', s: j }); j++; }

      // agrupar rachas y traducir a avisos
      let k = 0;
      while (k < ops.length) {
        const op = ops[k];

        if (op.t === 'ok') {
          const g = gPal[op.g], s = sPal[op.s];
          if (g.raw.toLowerCase() !== s.raw.toLowerCase()) {
            const igualSinTilde = sinTilde(g.raw.toLowerCase()) === sinTilde(s.raw.toLowerCase());
            avisos.push({
              clase: igualSinTilde ? 'tilde' : 'orto',
              tipo: 'ORT',
              linea: s.linea,
              dice: s.raw, debe: g.raw,
              texto: igualSinTilde
                ? `Tilde distinta a la del guion: <span class="tachado">${esc(s.raw)}</span> → <b>${esc(g.raw)}</b>`
                : `No coincide con el guion: <span class="tachado">${esc(s.raw)}</span> → <b>${esc(g.raw)}</b>`,
              palabras: [op.s]
            });
          }
          k++; continue;
        }

        if (op.t === 'falta') {
          const grupo = [];
          while (k < ops.length && ops[k].t === 'falta') { grupo.push(gPal[ops[k].g].raw); k++; }
          // ¿dónde cae en el video? en la línea de la siguiente palabra que sí coincide
          let linea = null;
          for (let z = k; z < ops.length; z++) { if (ops[z].s != null) { linea = sPal[ops[z].s].linea; break; } }
          if (linea == null) {
            for (let z = k - grupo.length - 1; z >= 0; z--) { if (ops[z] && ops[z].s != null) { linea = sPal[ops[z].s].linea; break; } }
          }
          if (linea == null) linea = 0;
          if (grupo.length >= 1) {
            avisos.push({
              clase: 'falta', tipo: 'FALTA', linea,
              dice: '', debe: grupo.join(' '),
              texto: grupo.length === 1
                ? `Falta en el subtítulo la palabra <b>${esc(grupo[0])}</b> (sí está en el guion)`
                : `Faltan ${grupo.length} palabras del guion: <b>${esc(grupo.join(' '))}</b>`,
              palabras: []
            });
          }
          continue;
        }

        // sobra
        const grupo = [], idxs = [];
        let linea = sPal[op.s].linea;
        while (k < ops.length && ops[k].t === 'sobra') { grupo.push(sPal[ops[k].s].raw); idxs.push(ops[k].s); k++; }
        avisos.push({
          clase: 'sobra', tipo: 'CTX', linea,
          dice: grupo.join(' '), debe: '',
          texto: grupo.length === 1
            ? `<b>${esc(grupo[0])}</b> no está en el guion aprobado (¿palabra suelta o mal transcrita?)`
            : `Estas ${grupo.length} palabras no están en el guion: <b>${esc(grupo.join(' '))}</b>`,
          palabras: idxs
        });
      }
    }
  }

  // ── B) revisión ortográfica independiente ───────────────────────
  const yaAvisadas = new Set(avisos.filter(a => a.clase !== 'falta').map(a => a.linea + '|' + norm(a.dice)));
  // el núcleo es la palabra sin la puntuación pegada: "facturación," → "facturación"
  const nucleo = t => String(t).replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '');
  sPal.forEach((p, idx) => {
    const sug = TILDES[p.norm];
    if (!sug) return;
    const palabra = nucleo(p.raw);
    if (sug.toLowerCase() === palabra.toLowerCase()) return;          // ya está bien escrita
    if (yaAvisadas.has(p.linea + '|' + p.norm)) return;               // ya avisada por el guion
    avisos.push({
      clase: 'orto', tipo: 'ORT', linea: p.linea,
      dice: palabra, debe: sug,
      texto: `Posible error de tilde: <span class="tachado">${esc(palabra)}</span> → <b>${esc(sug)}</b>`,
      palabras: [idx]
    });
  });

  // ── C) huecos de tiempo sospechosos (posible subtítulo sin generar) ──
  for (let z = 1; z < lineas.length; z++) {
    const hueco = lineas[z].inicio - lineas[z - 1].fin;
    if (hueco >= 2.2) {
      avisos.push({
        clase: 'falta', tipo: 'FALTA', linea: z,
        dice: '', debe: '',
        texto: `Hueco de <b>${hueco.toFixed(1)} s</b> sin subtítulo antes de esta línea. Comprueba si ahí se habla.`,
        palabras: []
      });
    }
  }

  // ── D) palabra resaltada (solo si el .srt viene del pipeline ESENCIA) ──
  const origen = origenDe(clip);
  if (origen.tipo === 'pipeline') {
    let seguidas = 0, avisadoSeguidas = false;
    lineas.forEach(l => {
      const marcas = l.texto.match(/\*\*([^*]+)\*\*/g) || [];

      if (marcas.length > 1) {
        avisos.push({
          clase: 'clave', tipo: 'CLAVE', linea: l.i,
          dice: marcas.map(x => x.replace(/\*\*/g, '')).join(' + '), debe: '',
          texto: `<b>${marcas.length} palabras resaltadas</b> en la misma línea. El estilo ESENCIA lleva una sola.`,
          palabras: []
        });
      }

      marcas.forEach(mk => {
        const p = mk.replace(/\*\*/g, '').trim();
        const n = norm(p);
        if (NO_CLAVE.has(n)) {
          avisos.push({
            clase: 'clave', tipo: 'CLAVE', linea: l.i,
            dice: p, debe: '',
            texto: `Está resaltada <b>${esc(p)}</b>, que es una palabra de relleno. El color debería ir en la palabra que sostiene la frase.`,
            palabras: []
          });
        }
        if (/\s/.test(p) && p.split(/\s+/).length > 2) {
          avisos.push({
            clase: 'clave', tipo: 'CLAVE', linea: l.i,
            dice: p, debe: '',
            texto: `El resalte cubre <b>${p.split(/\s+/).length} palabras</b> (<i>${esc(p)}</i>). Suele ir en una sola.`,
            palabras: []
          });
        }
      });

      if (marcas.length) {
        seguidas++;
        if (seguidas === 4 && !avisadoSeguidas) {
          avisadoSeguidas = true;
          avisos.push({
            clase: 'clave', tipo: 'CLAVE', linea: l.i,
            dice: '', debe: '',
            texto: `Cuarta línea seguida con palabra resaltada. Demasiado color junto: pierde fuerza.`,
            palabras: []
          });
        }
      } else { seguidas = 0; }
    });
  }

  // ── E) líneas demasiado largas para leerse ──────────────────────
  lineas.forEach(l => {
    const dur = l.fin - l.inicio;
    const chars = l.texto.replace(/\*\*/g, '').length;
    if (chars > 48 && dur > 0 && chars / dur > 28) {
      avisos.push({
        clase: 'sobra', tipo: 'OTRO', linea: l.i,
        dice: l.texto, debe: '',
        texto: `Línea muy rápida de leer: <b>${chars} caracteres en ${dur.toFixed(1)} s</b>. Conviene partirla.`,
        palabras: []
      });
    }
  });

  avisos.sort((a, b) => a.linea - b.linea);
  avisos.forEach((a, i) => { a.id = clip.id + '_a' + i; });
  return avisos;
}

/* ═════════════════ 6 · MONTAJE ═════════════════ */

const M = { guion: null, srts: {}, videos: {}, nombresSrt: {}, nombresVideo: {} };

function conectarDrop(zonaId, inputId, alRecibir, filtro) {
  const zona = $('#' + zonaId), input = $('#' + inputId);
  zona.addEventListener('click', () => input.click());
  input.addEventListener('change', e => {
    const fs = Array.from(e.target.files || []);
    if (fs.length) alRecibir(fs);
    input.value = '';
  });
  ['dragenter', 'dragover'].forEach(ev =>
    zona.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); zona.classList.add('encima'); }));
  ['dragleave', 'drop'].forEach(ev =>
    zona.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); if (ev === 'dragleave' && zona.contains(e.relatedTarget)) return; zona.classList.remove('encima'); }));
  zona.addEventListener('drop', e => {
    const fs = Array.from(e.dataTransfer.files || []).filter(filtro || (() => true));
    if (fs.length) alRecibir(fs); else toast('Ese tipo de archivo no va aquí', 'mal');
  });
}

function recibirDoc(archivos) {
  const f = archivos.find(a => /\.docx$/i.test(a.name)) || archivos[0];
  if (!f) return;
  $('#res-doc').classList.remove('oculto');
  $('#res-doc').innerHTML = '<div class="rc-nota">Leyendo el documento…</div>';
  leerDocx(f).then(texto => {
    const clips = parsearGuion(texto);
    if (!clips.length) throw new Error('No se encontró ningún bloque «CLIP nn» con su «B) Orden final del vídeo». Revisa que sea el documento correcto o pega el texto a mano.');
    M.guion = { archivo: f.name, clips };
    pintarResumenDoc();
    revisarMontaje();
  }).catch(err => {
    M.guion = null;
    $('#res-doc').innerHTML = `<div class="rc-nota" style="color:var(--rojo)">${esc(err.message)}</div>`;
    revisarMontaje();
  });
}

function recibirDocPegado() {
  const texto = $('#pegado-doc').value;
  if (!texto.trim()) { toast('Pega primero el texto', 'mal'); return; }
  const clips = parsearGuion(texto);
  if (!clips.length) { toast('No se reconoció ningún CLIP en ese texto', 'mal'); return; }
  M.guion = { archivo: 'texto pegado', clips };
  $('#res-doc').classList.remove('oculto');
  pintarResumenDoc();
  revisarMontaje();
}

function pintarResumenDoc() {
  const c = M.guion.clips;
  const sinGuion = c.filter(x => !x.guion.length);
  $('#res-doc').innerHTML =
    `<div class="rc-titulo">✓ ${c.length} clips leídos de <span class="rc-tag">${esc(M.guion.archivo)}</span></div>
     <div class="rc-lista">${c.map(x => `<span class="rc-tag${x.guion.length ? '' : ' mal'}">CLIP ${String(x.num).padStart(2,'0')}</span>`).join('')}</div>
     ${sinGuion.length ? `<div class="rc-nota" style="color:var(--ambar)">⚠ ${sinGuion.length} clip(s) sin bloque «Orden final del vídeo»: se podrán revisar, pero sin comparación automática.</div>` : ''}`;
  $('#paso-doc').classList.add('listo');
  $('#check-doc').textContent = '●';
}

function recibirSrt(archivos) {
  const validos = archivos.filter(a => /\.(srt|vtt)$/i.test(a.name));
  if (!validos.length) { toast('No hay archivos .srt válidos', 'mal'); return; }
  Promise.all(validos.map(f => leerTexto(f).then(t => ({ nombre: f.name, lineas: parsearSRT(t) }))))
    .then(res => {
      res.forEach(r => {
        const n = numDeArchivo(r.nombre);
        if (n == null) { M.srts['?' + r.nombre] = r; return; }
        M.srts[n] = r;
        M.nombresSrt[n] = r.nombre;
      });
      pintarResumenSrt();
      revisarMontaje();
    })
    .catch(err => toast(err.message, 'mal'));
}

function pintarResumenSrt() {
  const claves = Object.keys(M.srts).filter(k => !k.startsWith('?')).map(Number).sort((a, b) => a - b);
  const sueltos = Object.keys(M.srts).filter(k => k.startsWith('?'));
  const total = claves.reduce((a, k) => a + M.srts[k].lineas.length, 0);
  const pipe = claves.filter(k => origenDe(M.srts[k]).tipo === 'pipeline').length;
  const prem = claves.length - pipe;
  $('#res-srt').classList.remove('oculto');
  $('#res-srt').innerHTML =
    `<div class="rc-titulo">✓ ${claves.length} subtítulos · ${total} líneas en total</div>
     <div class="rc-lista">
       ${pipe ? `<span class="origen pipeline">${pipe} del pipeline ESENCIA</span>` : ''}
       ${prem ? `<span class="origen premiere">${prem} de Premiere</span>` : ''}
     </div>
     <div class="rc-lista">${claves.map(k => `<span class="rc-tag">${String(k).padStart(2,'0')} · ${M.srts[k].lineas.length}L${origenDe(M.srts[k]).tipo === 'pipeline' ? ' ·★' : ''}</span>`).join('')}</div>
     ${pipe ? '<div class="rc-nota">★ = trae palabras resaltadas. En esos se revisa además que el resalte esté bien puesto.</div>' : ''}
     ${sueltos.length ? `<div class="rc-nota" style="color:var(--ambar)">⚠ ${sueltos.length} archivo(s) sin número reconocible en el nombre. Renómbralos como <code>reel07.srt</code>.</div>` : ''}`;
  $('#paso-srt').classList.add('listo');
  $('#check-srt').textContent = '●';
}

function recibirVideo(archivos) {
  const validos = archivos.filter(a => /^video\//.test(a.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(a.name));
  if (!validos.length) { toast('No hay videos válidos', 'mal'); return; }
  validos.forEach(f => {
    const n = numDeArchivo(f.name);
    if (n == null) return;
    if (M.videos[n]) URL.revokeObjectURL(M.videos[n].url);
    M.videos[n] = { url: URL.createObjectURL(f), nombre: f.name };
    M.nombresVideo[n] = f.name;
  });
  const claves = Object.keys(M.videos).map(Number).sort((a, b) => a - b);
  $('#res-video').classList.remove('oculto');
  $('#res-video').innerHTML =
    `<div class="rc-titulo">✓ ${claves.length} videos listos</div>
     <div class="rc-lista">${claves.map(k => `<span class="rc-tag">${String(k).padStart(2,'0')}</span>`).join('')}</div>
     <div class="rc-nota">Los videos no salen de tu computador ni se guardan en el registro.</div>`;
  $('#paso-video').classList.add('listo');
  $('#check-video').textContent = '●';
  revisarMontaje();
}

function revisarMontaje() {
  const hayDoc = !!M.guion;
  const haySrt = Object.keys(M.srts).some(k => !k.startsWith('?'));
  const aviso = $('#montaje-aviso');
  const cliente = $('#in-cliente').value.trim();
  $('#paso-datos').classList.toggle('listo', !!cliente);
  $('#check-datos').textContent = cliente ? '●' : '○';

  if (!hayDoc || !haySrt) {
    aviso.className = 'aviso';
    aviso.textContent = !hayDoc ? 'Falta el documento con los guiones.' : 'Faltan los archivos .srt.';
    $('#btn-empezar').disabled = true;
    $('#tabla-emparejado').classList.add('oculto');
    return;
  }

  const filas = emparejar();
  const conSrt = filas.filter(f => f.srt).length;
  const conVid = filas.filter(f => f.video).length;
  aviso.className = 'aviso ok';
  aviso.textContent = `${conSrt} de ${filas.length} clips tienen subtítulo · ${conVid} tienen video. Todo listo.`;
  $('#btn-empezar').disabled = conSrt === 0;
  pintarEmparejado(filas);
}

function emparejar() {
  const nums = new Set();
  (M.guion ? M.guion.clips : []).forEach(c => nums.add(c.num));
  Object.keys(M.srts).forEach(k => { if (!k.startsWith('?')) nums.add(Number(k)); });
  return Array.from(nums).sort((a, b) => a - b).map(n => ({
    num: n,
    clip: (M.guion ? M.guion.clips : []).find(c => c.num === n) || null,
    srt: M.srts[n] || null,
    video: M.videos[n] || null
  }));
}

function pintarEmparejado(filas) {
  const t = $('#tabla-emparejado');
  t.classList.remove('oculto');
  t.innerHTML = `<h3>Emparejado automático</h3>
    <table class="tabla">
      <thead><tr><th>Clip</th><th>Título del guion</th><th>Guion</th><th>Subtítulo</th><th>Video</th></tr></thead>
      <tbody>${filas.map(f => `
        <tr>
          <td class="mono">${String(f.num).padStart(2, '0')}</td>
          <td>${f.clip ? esc(f.clip.titulo) : '<span class="medio">— sin entrada en el documento —</span>'}</td>
          <td class="${f.clip && f.clip.guion.length ? 'si' : 'medio'}">${f.clip && f.clip.guion.length ? f.clip.guion.length + ' frases' : 'no'}</td>
          <td class="${f.srt ? 'si' : 'no'}">${f.srt ? f.srt.lineas.length + ' líneas' : 'falta'}</td>
          <td class="${f.video ? 'si' : 'medio'}">${f.video ? 'sí' : 'no'}</td>
        </tr>`).join('')}
      </tbody></table>`;
}

function crearClip(fila) {
  return {
    id: 'c' + String(fila.num).padStart(3, '0'),
    num: fila.num,
    titulo: fila.clip ? fila.clip.titulo : 'Clip ' + fila.num,
    meta: fila.clip ? (fila.clip.meta || '') : '',
    guion: fila.clip ? fila.clip.guion.slice() : [],
    srtArchivo: fila.srt ? fila.srt.nombre : null,
    videoArchivo: fila.video ? fila.video.nombre : null,
    lineas: fila.srt ? fila.srt.lineas.map(l => Object.assign({}, l)) : [],
    estado: 'pendiente',
    nota: '',
    sync: 0,
    auditIgnorados: []
  };
}

function empezarRevision() {
  const filas = emparejar().filter(f => f.srt);
  if (!filas.length) { toast('No hay ningún clip con subtítulo', 'mal'); return; }

  S.proyecto = {
    id: idNuevo('p'),
    cliente: $('#in-cliente').value.trim() || 'Sin nombre',
    revisor: $('#in-revisor').value.trim() || 'Sin firmar',
    estilo:  $('#in-estilo').value,
    fecha:   $('#in-fecha').value || new Date().toISOString().slice(0, 10),
    creado:  new Date().toISOString()
  };
  S.clips   = filas.map(crearClip);
  S.errores = [];
  S.actual  = 0;
  S.videos  = {};
  Object.keys(M.videos).forEach(k => { S.videos[k] = M.videos[k]; });

  S.clips.forEach(c => { c.avisos = auditar(c); });

  document.documentElement.style.setProperty('--ambar', COLOR_ESTILO[S.proyecto.estilo] || '#ffbb38');
  irA('revision');
  pintarTodo();
  guardarSesion();
  toast(`Revisión montada: ${S.clips.length} clips`, 'ok');
}

/* ═════════════════ 7 · NAVEGACIÓN ═════════════════ */

function irA(vista) {
  $$('.vista').forEach(v => v.classList.add('oculto'));
  $('#vista-' + vista).classList.remove('oculto');
  $$('.pest').forEach(p => p.classList.toggle('activa', p.dataset.vista === vista));
  document.body.classList.toggle('revisando', vista === 'revision');
  try { window.scrollTo(0, 0); } catch (e) { /* entornos sin scroll */ }
  if (vista === 'reporte') pintarReporte();
  if (vista === 'registro') pintarRegistro();
}

function habilitarPestanas() {
  $$('.pest').forEach(p => {
    if (p.dataset.vista === 'revision' || p.dataset.vista === 'reporte') p.disabled = !S.proyecto;
  });
}

/* ═════════════════ 8 · PINTADO DE LA REVISIÓN ═════════════════ */

function clipActual() { return S.clips[S.actual] || null; }
function erroresDe(id) { return S.errores.filter(e => e.clipId === id); }

function pintarTodo() {
  habilitarPestanas();
  pintarCabecera();
  pintarLista();
  pintarClip();
}

function pintarCabecera() {
  if (!S.proyecto) { $('#cabecera-proyecto').classList.add('oculto'); return; }
  const r = resumen();
  const hechos = r.aprobados + r.conErrores;
  $('#cabecera-proyecto').classList.remove('oculto');
  $('#cab-cliente').textContent = S.proyecto.cliente;
  $('#cab-conteo').textContent  = `${r.clips} clips · ${r.errores} errores`;
  $('#cab-progreso-relleno').style.width = (r.clips ? (hechos / r.clips * 100) : 0) + '%';
  $('#cab-progreso-txt').textContent = `${hechos}/${r.clips}`;
}

function pintarLista() {
  const cont = $('#clips-scroll');
  const q = S.busqueda.toLowerCase();
  const html = S.clips.map((c, i) => {
    const errs = erroresDe(c.id).length;
    if (S.filtro === 'pendiente' && c.estado !== 'pendiente') return '';
    if (S.filtro === 'errores'   && errs === 0) return '';
    if (S.filtro === 'aprobado'  && c.estado !== 'aprobado') return '';
    if (q && !(c.titulo.toLowerCase().includes(q) || String(c.num).includes(q))) return '';
    const avisos = (c.avisos || []).filter(a => !c.auditIgnorados.includes(a.id)).length;
    return `<div class="clip-item ${i === S.actual ? 'activo' : ''}" data-i="${i}">
      <div class="ci-num"><span class="punto-estado ${c.estado}"></span>CLIP ${String(c.num).padStart(2, '0')}</div>
      <div class="ci-tit">${esc(c.titulo)}</div>
      <div class="ci-pie">
        ${errs ? `<span class="ci-badge err">${errs} error${errs > 1 ? 'es' : ''}</span>` : ''}
        ${!errs && c.estado === 'aprobado' ? '<span class="ci-badge ok">limpio</span>' : ''}
        ${avisos && !errs ? `<span class="ci-badge nov">${avisos} aviso${avisos > 1 ? 's' : ''}</span>` : ''}
        ${!c.lineas.length ? '<span class="ci-badge">sin srt</span>' : ''}
      </div>
    </div>`;
  }).join('');
  cont.innerHTML = html || '<div class="vacio">Ningún clip con ese filtro</div>';
  const act = $('.clip-item.activo', cont);
  if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
}

function pintarClip() {
  const c = clipActual();
  if (!c) return;
  const errs = erroresDe(c.id);

  const org = origenDe(c);
  $('#clip-titulo').textContent = `CLIP ${String(c.num).padStart(2, '0')} — ${c.titulo}`;
  $('#clip-meta').innerHTML =
    `${c.meta ? esc(c.meta) + ' · ' : ''}
     <span class="mono">${c.lineas.length} líneas</span>
     <span class="mono">${c.lineas.length ? tcCorto(c.lineas[c.lineas.length - 1].fin) : '0:00'}</span>
     ${c.srtArchivo ? `<span class="mono">${esc(c.srtArchivo)}</span>` : ''}
     <span class="origen ${org.tipo}" title="${org.tipo === 'pipeline' ? 'Trae palabras resaltadas: se revisa también el resalte' : 'Sin palabras resaltadas: no se revisa el resalte'}">${org.nom}</span>
     ${c.guion.length ? `<span class="mono">${c.guion.length} frases en guion</span>` : '<span class="mono" style="color:var(--ambar)">sin guion</span>'}`;

  $('#btn-aprobar').classList.toggle('on', c.estado === 'aprobado');
  $('#btn-rehacer').classList.toggle('on', c.estado === 'rehacer');
  $('#nota-clip').value = c.nota || '';
  $('#sync-valor').value = (c.sync || 0).toFixed(2);

  pintarAuditoria(c);
  pintarLineas(c, errs);
  pintarErroresClip(c, errs);
  cargarVideo(c);
  $('#centro-scroll').scrollTop = 0;
}

function pintarAuditoria(c) {
  const avisos = (c.avisos || []).filter(a => !c.auditIgnorados.includes(a.id));
  const res = $('#auditoria-resumen'), lista = $('#auditoria-lista');

  if (!c.guion.length) {
    res.innerHTML = '<span class="ar-pill alerta">Este clip no tiene guion en el documento: solo revisión manual</span>';
  } else {
    const nF = avisos.filter(a => a.clase === 'falta').length;
    const nS = avisos.filter(a => a.clase === 'sobra').length;
    const nT = avisos.filter(a => a.clase === 'tilde' || a.clase === 'orto').length;
    const nC = avisos.filter(a => a.clase === 'clave').length;
    res.innerHTML =
      `<span class="ar-pill ${avisos.length ? 'alerta' : 'ok'}">${avisos.length ? avisos.length + ' avisos' : 'sin avisos automáticos'}</span>
       ${nF ? `<span class="ar-pill mal">${nF} falta${nF > 1 ? 'n' : ''}</span>` : ''}
       ${nS ? `<span class="ar-pill alerta">${nS} sobra${nS > 1 ? 'n' : ''} / no coinciden</span>` : ''}
       ${nT ? `<span class="ar-pill alerta">${nT} de ortografía</span>` : ''}
       ${nC ? `<span class="ar-pill alerta">${nC} de resalte</span>` : ''}`;
  }

  lista.innerHTML = avisos.length
    ? avisos.map(a => {
        const l = c.lineas[a.linea];
        const t = l ? l.inicio + (c.sync || 0) : 0;
        return `<div class="audit-item" data-aviso="${a.id}" data-linea="${a.linea}">
          <span class="ai-tc" data-t="${t}">${tc(t)}</span>
          <div class="ai-cuerpo">
            <div class="ai-tipo ${a.clase}">${a.clase === 'falta' ? 'falta' : a.clase === 'sobra' ? 'no está en el guion' : a.clase === 'tilde' ? 'tilde' : a.clase === 'clave' ? 'palabra resaltada' : 'ortografía'}</div>
            <div class="ai-txt">${a.texto}</div>
          </div>
          <button class="ai-btn" data-accion="anotar" data-aviso="${a.id}">Anotar</button>
          <button class="ai-btn" data-accion="ignorar" data-aviso="${a.id}" title="Está bien así">Está bien</button>
        </div>`;
      }).join('')
    : (c.guion.length ? '<div class="audit-vacio">✓ El subtítulo coincide con el guion aprobado. Aun así, revisa el video: la máquina no oye.</div>' : '');

  const gp = $('#guion-panel');
  gp.innerHTML = c.guion.length
    ? `<h4>B) Orden final del vídeo — guion aprobado</h4><ol>${c.guion.map(g => `<li>${esc(g)}</li>`).join('')}</ol>`
    : '<h4>Sin guion</h4><p>Este clip no aparece en el documento cargado.</p>';
}

/** marca en la línea las palabras señaladas por la auditoría y los errores */
function pintarLineas(c, errs) {
  const cont = $('#lineas');
  if (!c.lineas.length) {
    cont.innerHTML = '<div class="vacio">Este clip no tiene archivo .srt cargado.</div>';
    return;
  }

  // índice global de palabra → clase
  const marcas = {};
  (c.avisos || []).filter(a => !c.auditIgnorados.includes(a.id)).forEach(a => {
    (a.palabras || []).forEach(p => { marcas[p] = a.clase === 'sobra' ? 'dif-sobra' : (a.clase === 'tilde' ? 'dif-tilde' : 'dif-sobra'); });
  });
  const errPorLinea = {};
  errs.forEach(e => { (errPorLinea[e.linea] = errPorLinea[e.linea] || []).push(e); });

  let g = 0; // contador global de palabras
  const html = c.lineas.map((l, i) => {
    const t = l.inicio + (c.sync || 0);
    const eL = errPorLinea[i] || [];
    const huecoAnt = i > 0 ? (l.inicio - c.lineas[i - 1].fin) : 0;
    const palabrasErr = new Set(eL.map(e => norm(e.dice)).filter(Boolean));

    const partes = l.texto.split(/(\*\*[^*]+\*\*)/g).filter(x => x !== '');
    let cuerpo = '';
    partes.forEach(p => {
      const resaltada = /^\*\*.*\*\*$/.test(p);
      const limpio = p.replace(/\*\*/g, '');
      limpio.split(/(\s+)/).forEach(tok => {
        if (/^\s+$/.test(tok)) { cuerpo += tok; return; }
        if (!tok) return;
        const n = norm(tok);
        if (!n) { cuerpo += esc(tok); return; }
        const cl = ['palabra'];
        if (resaltada) cl.push('resaltada');
        if (marcas[g]) cl.push(marcas[g]);
        if (palabrasErr.has(n)) cl.push('err');
        cuerpo += `<span class="${cl.join(' ')}" data-l="${i}" data-p="${esc(tok)}">${esc(tok)}</span>`;
        g++;
      });
    });

    return (huecoAnt >= 2.2 ? `<div class="hueco">${huecoAnt.toFixed(1)}s sin subtítulo</div>` : '') +
      `<div class="linea ${eL.length ? 'con-error' : ''}" data-l="${i}" id="linea-${i}">
        <span class="l-tc" data-l="${i}" title="Ir a este segundo y usarlo de referencia">${tc(t)}</span>
        <div class="l-txt">${cuerpo}</div>
        <div class="l-marcas">
          ${eL.map(e => `<span class="l-marca t-${e.tipo}" title="${esc(etiquetaTipo(e))}: ${esc(e.debe || e.nota || '')}" data-err="${e.id}">${esc(etiquetaCorta(e))}</span>`).join('')}
          <button class="l-add" data-l="${i}">+ error</button>
        </div>
      </div>`;
  }).join('');
  cont.innerHTML = html;
}

function pintarErroresClip(c, errs) {
  const cont = $('#errores-clip');
  const badge = $('#conteo-errores-clip');
  badge.textContent = errs.length;
  badge.classList.toggle('hay', errs.length > 0);
  cont.innerHTML = errs.length
    ? errs.slice().sort((a, b) => a.t - b.t).map(e => `
      <div class="ec-item" data-err="${e.id}">
        <span class="ec-tc">${tc(e.t)}</span>
        <div class="ec-cuerpo">
          <div class="ec-tipo t-${e.tipo}">${esc(etiquetaTipo(e))}</div>
          <div class="ec-txt">${e.dice ? `<span style="text-decoration:line-through;opacity:.65">${esc(e.dice)}</span> ` : ''}${e.debe ? '→ <b>' + esc(e.debe) + '</b>' : ''}${!e.dice && !e.debe ? esc(e.nota || 'sin detalle') : ''}</div>
        </div>
        <span class="ec-x" data-borrar="${e.id}" title="Borrar">×</span>
      </div>`).join('')
    : '<div class="vacio">Ninguno todavía</div>';

  // marcas en la línea de tiempo
  const v = $('#video');
  const cont2 = $('#lt-marcas');
  if (v.duration && isFinite(v.duration)) {
    cont2.innerHTML = errs.map(e => `<div class="lt-marca" style="left:${Math.min(100, e.t / v.duration * 100)}%"></div>`).join('');
  } else cont2.innerHTML = '';
}

/* ═════════════════ 9 · VIDEO ═════════════════ */

const V = { raf: null, lineaViva: -1 };

function cargarVideo(c) {
  const v = $('#video'), sin = $('#sin-video');
  const info = S.videos[c.num];
  if (info) {
    if (v.src !== info.url) { v.src = info.url; v.load(); }
    v.classList.remove('oculto');
    sin.classList.add('oculto');
  } else {
    v.removeAttribute('src'); v.load();
    v.classList.add('oculto');
    sin.classList.remove('oculto');
  }
  $('#overlay-sub').innerHTML = '';
  V.lineaViva = -1;
  S.lineaRef = null;
  $('#tiempo').textContent = '0:00 / 0:00';
  $('#lt-relleno').style.width = '0%';
}

function bucleVideo() {
  const v = $('#video'), c = clipActual();
  if (c && v.src) {
    const t = v.currentTime;
    const sync = c.sync || 0;
    let viva = -1;
    for (let i = 0; i < c.lineas.length; i++) {
      const l = c.lineas[i];
      if (t >= l.inicio + sync - 0.02 && t <= l.fin + sync + 0.02) { viva = i; break; }
    }
    if (viva !== V.lineaViva) {
      $$('.linea.activa').forEach(el => el.classList.remove('activa'));
      $$('.audit-item.viva').forEach(el => el.classList.remove('viva'));
      if (viva >= 0) {
        $$('.audit-item[data-linea="' + viva + '"]').forEach(el => el.classList.add('viva'));
        const el = $('#linea-' + viva);
        if (el) {
          el.classList.add('activa');
          if ($('#chk-autoscroll').checked && !v.paused) {
            const cont = $('#centro-scroll');
            const rc = cont.getBoundingClientRect(), re = el.getBoundingClientRect();
            if (re.top < rc.top + 90 || re.bottom > rc.bottom - 90) {
              cont.scrollTop += (re.top - rc.top) - rc.height * 0.42;
            }
          }
        }
        const l = c.lineas[viva];
        $('#overlay-sub').innerHTML = '<span class="fondo">' +
          esc(l.texto).replace(/\*\*([^*]+)\*\*/g, '<span class="clave">$1</span>') + '</span>';
      } else {
        $('#overlay-sub').innerHTML = '';
      }
      V.lineaViva = viva;
    }
    if (v.duration && isFinite(v.duration)) {
      $('#tiempo').textContent = tcCorto(t) + ' / ' + tcCorto(v.duration);
      $('#lt-relleno').style.width = (t / v.duration * 100) + '%';
    }
  }
  V.raf = requestAnimationFrame(bucleVideo);
}

function irASegundo(t) {
  const v = $('#video');
  if (!v.src) { toast('No hay video cargado para este clip', 'mal'); return; }
  v.currentTime = Math.max(0, t);
}

/* ═════════════════ 10 · ERRORES ═════════════════ */

function abrirModal(datos) {
  S.modal.abierto = true;
  S.modal.editando = datos.id || null;
  const c = clipActual();
  const l = datos.linea != null ? c.lineas[datos.linea] : null;

  $('#mc-clip').textContent = `CLIP ${String(c.num).padStart(2, '0')} — ${c.titulo}`;
  $('#mc-tc').textContent = tc(datos.t);
  $('#mc-frase').innerHTML = l
    ? esc(l.texto.replace(/\*\*/g, '')).replace(
        datos.dice ? new RegExp('(' + datos.dice.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'i') : /$^/,
        '<mark>$1</mark>')
    : '<span style="color:var(--texto3)">Anotación en el segundo ' + tc(datos.t) + '</span>';

  $('#mc-dice').value = datos.dice || '';
  $('#mc-debe').value = datos.debe || '';
  $('#mc-nota').value = datos.nota || '';
  $$('#modal-tipos .tipo').forEach(b => b.classList.toggle('activa', b.dataset.tipo === (datos.tipo || 'ORT')));
  $$('#modal-gravedad .grav').forEach(b => b.classList.toggle('activa', b.dataset.grav === (datos.gravedad || 'media')));
  $('#mc-borrar').style.display = datos.id ? '' : 'none';

  // el botón «Palabra resaltada» solo tiene sentido con los .srt del pipeline
  $('#tipo-clave').classList.toggle('oculto', origenDe(c).tipo !== 'pipeline');
  // campo libre para bautizar cualquier otro error
  $('#mc-tipo-libre').value = datos.tipoLibre || '';
  pintarChipsTipos(datos.tipoLibre || '');
  $('#modal-otro').classList.toggle('oculto', (datos.tipo || 'ORT') !== 'OTRO');

  S.modal.borrador = {
    id: datos.id || null,
    clipId: c.id, clipNum: c.num, clipTitulo: c.titulo,
    linea: datos.linea != null ? datos.linea : null,
    t: datos.t,
    avisoId: datos.avisoId || null
  };
  $('#modal-fondo').classList.remove('oculto');
  setTimeout(() => $('#mc-debe').focus(), 60);
}

/** etiquetas propias que el revisor ya usó en este proyecto, para reutilizarlas con un clic */
function pintarChipsTipos(activa) {
  const usados = (S.proyecto && S.proyecto.tiposLibres) ? S.proyecto.tiposLibres : [];
  const cont = $('#mc-tipo-chips');
  cont.innerHTML = usados.length
    ? usados.map(t => `<button type="button" class="chip-tipo ${t === activa ? 'activa' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')
    : '<span class="chips-vacio">Las etiquetas que crees irán apareciendo aquí para reutilizarlas.</span>';
}

function recordarTipoLibre(t) {
  if (!t || !S.proyecto) return;
  S.proyecto.tiposLibres = S.proyecto.tiposLibres || [];
  const existe = S.proyecto.tiposLibres.find(x => x.toLowerCase() === t.toLowerCase());
  if (!existe) S.proyecto.tiposLibres.unshift(t);
  S.proyecto.tiposLibres = S.proyecto.tiposLibres.slice(0, 12);
}

function cerrarModal() {
  S.modal.abierto = false;
  S.modal.editando = null;
  $('#modal-fondo').classList.add('oculto');
}

function guardarError() {
  const b = S.modal.borrador;
  if (!b) return;
  const tipo = ($('#modal-tipos .activa') || {}).dataset ? $('#modal-tipos .activa').dataset.tipo : 'OTRO';
  const grav = ($('#modal-gravedad .activa') || {}).dataset ? $('#modal-gravedad .activa').dataset.grav : 'media';
  const dice = $('#mc-dice').value.trim();
  const debe = $('#mc-debe').value.trim();
  const nota = $('#mc-nota').value.trim();
  const tipoLibre = tipo === 'OTRO' ? $('#mc-tipo-libre').value.trim() : '';

  if (!dice && !debe && !nota && !tipoLibre) { toast('Escribe al menos qué dice, qué debería decir o una nota', 'mal'); return; }
  recordarTipoLibre(tipoLibre);

  if (b.id) {
    const e = S.errores.find(x => x.id === b.id);
    if (e) Object.assign(e, { tipo, tipoLibre, dice, debe, nota, gravedad: grav, editado: new Date().toISOString() });
  } else {
    S.errores.push({
      id: idNuevo('e'),
      clipId: b.clipId, clipNum: b.clipNum, clipTitulo: b.clipTitulo,
      linea: b.linea, t: b.t,
      tc: tc(b.t), tcLargo: tcLargo(b.t),
      tipo, tipoLibre, dice, debe, nota, gravedad: grav,
      avisoId: b.avisoId || null,
      revisor: S.proyecto ? S.proyecto.revisor : '',
      creado: new Date().toISOString()
    });
    const c = clipActual();
    if (c.estado === 'pendiente' || c.estado === 'aprobado') c.estado = 'rehacer';
  }
  cerrarModal();
  pintarTodo();
  guardarSesion();
  toast(b.id ? 'Error actualizado' : 'Error anotado', 'ok');
}

function borrarError(id) {
  S.errores = S.errores.filter(e => e.id !== id);
  cerrarModal();
  pintarTodo();
  guardarSesion();
  toast('Error borrado');
}

function anotarAviso(avisoId, silencioso) {
  const c = clipActual();
  const a = (c.avisos || []).find(x => x.id === avisoId);
  if (!a) return;
  const l = c.lineas[a.linea];
  const t = (l ? l.inicio : 0) + (c.sync || 0);
  if (silencioso) {
    S.errores.push({
      id: idNuevo('e'),
      clipId: c.id, clipNum: c.num, clipTitulo: c.titulo,
      linea: a.linea, t, tc: tc(t), tcLargo: tcLargo(t),
      tipo: a.tipo, dice: a.dice, debe: a.debe,
      nota: a.texto.replace(/<[^>]+>/g, ''),
      gravedad: a.clase === 'falta' ? 'alta' : 'media',
      avisoId: a.id, revisor: S.proyecto.revisor, creado: new Date().toISOString()
    });
    if (!c.auditIgnorados.includes(a.id)) c.auditIgnorados.push(a.id);
    if (c.estado !== 'rehacer') c.estado = 'rehacer';
    return;
  }
  abrirModal({
    linea: a.linea, t, tipo: a.tipo, dice: a.dice, debe: a.debe,
    nota: a.texto.replace(/<[^>]+>/g, ''),
    gravedad: a.clase === 'falta' ? 'alta' : 'media',
    avisoId: a.id
  });
}

/* ═════════════════ 11 · REPORTE ═════════════════ */

function pintarReporte() {
  if (!S.proyecto) return;
  const r = resumen();
  $('#rep-sub').textContent =
    `${S.proyecto.cliente} · revisado por ${S.proyecto.revisor} · ${S.proyecto.fecha} · estilo ${S.proyecto.estilo}`;

  $('#rep-tarjetas').innerHTML = `
    <div class="rt"><div class="rt-num">${r.clips}</div><div class="rt-lab">clips</div></div>
    <div class="rt ok"><div class="rt-num">${r.aprobados}</div><div class="rt-lab">aprobados</div></div>
    <div class="rt mal"><div class="rt-num">${r.conErrores}</div><div class="rt-lab">con arreglos</div></div>
    <div class="rt med"><div class="rt-num">${r.pendientes}</div><div class="rt-lab">sin revisar</div></div>
    <div class="rt mal"><div class="rt-num">${r.errores}</div><div class="rt-lab">errores anotados</div></div>`;

  const conAlgo = S.clips.filter(c => erroresDe(c.id).length || c.nota || c.estado !== 'pendiente');
  if (!conAlgo.length) {
    $('#rep-tabla').innerHTML = '<div class="rep-vacio"><h3>Todavía no hay nada que reportar</h3><p>Revisa algún clip y vuelve aquí.</p></div>';
    return;
  }

  $('#rep-tabla').innerHTML = conAlgo.map(c => {
    const errs = erroresDe(c.id).sort((a, b) => a.t - b.t);
    return `<div class="rep-clip">
      <div class="rc-cab">
        <span class="mono">CLIP ${String(c.num).padStart(2, '0')}</span>
        <h3>${esc(c.titulo)}</h3>
        ${c.srtArchivo ? `<span class="mono">${esc(c.srtArchivo)}</span>` : ''}
        <span class="rc-estado ${c.estado}">${c.estado === 'aprobado' ? 'aprobado' : c.estado === 'rehacer' ? 'necesita arreglos' : 'pendiente'}</span>
      </div>
      ${c.nota ? `<div class="rc-nota-gen"><b>Nota general:</b> ${esc(c.nota)}</div>` : ''}
      ${errs.length ? `<table class="tabla">
        <thead><tr><th style="width:100px">Segundo</th><th style="width:130px">Tipo</th><th>Dice</th><th>Debe decir</th><th>Nota</th></tr></thead>
        <tbody>${errs.map(e => `<tr>
          <td class="mono">${e.tc} <span style="opacity:.5">(${e.tcLargo})</span></td>
          <td class="t-${e.tipo}">${esc(etiquetaTipo(e))}${e.gravedad === 'alta' ? ' <b>!</b>' : ''}</td>
          <td>${e.dice ? esc(e.dice) : '<span style="opacity:.4">—</span>'}</td>
          <td><b>${e.debe ? esc(e.debe) : '<span style="opacity:.4">—</span>'}</b></td>
          <td style="color:var(--texto2)">${esc(e.nota || '')}</td>
        </tr>`).join('')}</tbody></table>` : '<div class="rc-nota-gen" style="color:var(--verde)">Sin errores anotados.</div>'}
    </div>`;
  }).join('');
}

function exportarCSV() {
  const cab = ['Clip', 'Titulo', 'Archivo SRT', 'Origen SRT', 'Segundo', 'Timecode', 'Tipo', 'Gravedad', 'Dice', 'Debe decir', 'Nota', 'Linea del subtitulo', 'Revisor'];
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const filas = S.errores.slice().sort((a, b) => a.clipNum - b.clipNum || a.t - b.t).map(e => {
    const c = S.clips.find(x => x.id === e.clipId);
    const l = c && e.linea != null ? c.lineas[e.linea] : null;
    return [
      'CLIP ' + String(e.clipNum).padStart(2, '0'), e.clipTitulo, c ? (c.srtArchivo || '') : '',
      c ? origenDe(c).nom : '',
      e.tc, e.tcLargo, etiquetaTipo(e), e.gravedad,
      e.dice, e.debe, e.nota, l ? l.texto.replace(/\*\*/g, '') : '', e.revisor
    ].map(q).join(',');
  });
  const csv = '\ufeff' + cab.map(q).join(',') + '\n' + filas.join('\n');
  descargar(nombreArchivo('csv'), csv, 'text/csv');
  toast('CSV descargado', 'ok');
}

function nombreArchivo(ext) {
  const p = S.proyecto;
  return `REVISION_${limpiarNombreArchivo(p.cliente)}_${p.fecha}.${ext}`;
}

function exportarHTML() {
  const r = resumen(), p = S.proyecto;
  const conAlgo = S.clips.filter(c => erroresDe(c.id).length || c.nota);
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<title>Revisión ${esc(p.cliente)} · ${p.fecha}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f6f6f8;color:#16161a;padding:32px 20px;line-height:1.55}
.w{max-width:980px;margin:0 auto}
h1{font-size:26px;margin-bottom:5px;letter-spacing:-.02em}
.sub{color:#6a6a76;font-size:14px;margin-bottom:26px}
.res{display:flex;gap:11px;flex-wrap:wrap;margin-bottom:28px}
.rc{background:#fff;border:1px solid #e3e3e9;border-radius:11px;padding:14px 20px;min-width:112px}
.rc b{display:block;font-size:26px;letter-spacing:-.02em}
.rc span{font-size:11px;color:#83838f;text-transform:uppercase;letter-spacing:.05em}
.clip{background:#fff;border:1px solid #e3e3e9;border-radius:11px;margin-bottom:15px;overflow:hidden}
.ch{padding:13px 18px;border-bottom:1px solid #eeeef2;display:flex;gap:11px;align-items:center;flex-wrap:wrap}
.ch b{font-size:15px}.ch code{font-family:ui-monospace,Menlo,monospace;font-size:12px;color:#83838f}
.est{margin-left:auto;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;padding:3px 11px;border-radius:20px}
.est.aprobado{background:#e3f9ee;color:#0d7a4d}.est.rehacer{background:#ffe9ec;color:#c0233a}.est.pendiente{background:#f0f0f4;color:#6a6a76}
.nota{padding:11px 18px;background:#fafafc;font-size:13px;border-bottom:1px solid #eeeef2}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;padding:9px 18px;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:#83838f;border-bottom:1px solid #eeeef2}
td{padding:10px 18px;border-bottom:1px solid #f3f3f6;vertical-align:top}
tr:last-child td{border-bottom:none}
.tc{font-family:ui-monospace,Menlo,monospace;font-size:12px;white-space:nowrap}
.tipo{font-weight:600;white-space:nowrap}
.ORT{color:#c0398a}.CTX{color:#b57905}.ILE{color:#7a3fd0}.FALTA{color:#c0233a}.SYNC{color:#0a72b8}.OTRO{color:#6a6a76}
.dice{text-decoration:line-through;color:#9a9aa6}
.debe{font-weight:600}
.alta::after{content:" !";color:#c0233a;font-weight:800}
.pie{margin-top:34px;padding-top:18px;border-top:1px solid #e3e3e9;font-size:11.5px;color:#83838f;text-align:center}
@media print{body{background:#fff;padding:0}.clip{break-inside:avoid}}
</style></head><body><div class="w">
<h1>Revisión de subtítulos — ${esc(p.cliente)}</h1>
<div class="sub">Revisado por <b>${esc(p.revisor)}</b> · ${p.fecha} · estilo ${esc(p.estilo)} · ${r.clips} clips</div>
<div class="res">
  <div class="rc"><b>${r.clips}</b><span>clips</span></div>
  <div class="rc"><b style="color:#0d7a4d">${r.aprobados}</b><span>aprobados</span></div>
  <div class="rc"><b style="color:#c0233a">${r.conErrores}</b><span>con arreglos</span></div>
  <div class="rc"><b style="color:#b57905">${r.pendientes}</b><span>sin revisar</span></div>
  <div class="rc"><b style="color:#c0233a">${r.errores}</b><span>errores</span></div>
</div>
${conAlgo.length ? conAlgo.map(c => {
  const errs = erroresDe(c.id).sort((a, b) => a.t - b.t);
  return `<div class="clip">
    <div class="ch"><code>CLIP ${String(c.num).padStart(2, '0')}</code><b>${esc(c.titulo)}</b>
      ${c.srtArchivo ? `<code>${esc(c.srtArchivo)}</code>` : ''}
      <span class="est ${c.estado}">${c.estado === 'aprobado' ? 'aprobado' : c.estado === 'rehacer' ? 'necesita arreglos' : 'pendiente'}</span></div>
    ${c.nota ? `<div class="nota"><b>Nota general:</b> ${esc(c.nota)}</div>` : ''}
    ${errs.length ? `<table><thead><tr><th>Segundo</th><th>Tipo</th><th>Dice</th><th>Debe decir</th><th>Nota</th></tr></thead><tbody>
      ${errs.map(e => `<tr>
        <td class="tc">${e.tc}<br><span style="color:#a8a8b4">${e.tcLargo}</span></td>
        <td class="tipo ${e.tipo}${e.gravedad === 'alta' ? ' alta' : ''}">${esc(etiquetaTipo(e))}</td>
        <td class="dice">${esc(e.dice || '—')}</td>
        <td class="debe">${esc(e.debe || '—')}</td>
        <td style="color:#6a6a76">${esc(e.nota || '')}</td></tr>`).join('')}
      </tbody></table>` : '<div class="nota" style="color:#0d7a4d">Sin errores anotados.</div>'}
  </div>`;
}).join('') : '<p style="color:#83838f">Sin observaciones.</p>'}
<div class="pie">REVISOR ESENCIA · generado el ${new Date().toLocaleString('es-ES')}<br>
Desarrollado por Juan Pablo Villa con Claude (Anthropic)</div>
</div></body></html>`;
  descargar(nombreArchivo('html'), html, 'text/html');
  toast('Reporte HTML descargado', 'ok');
}

function textoPlano() {
  const p = S.proyecto, r = resumen();
  let out = `REVISIÓN DE SUBTÍTULOS — ${p.cliente}\n`;
  out += `Revisó: ${p.revisor} · ${p.fecha}\n`;
  out += `${r.clips} clips · ${r.aprobados} aprobados · ${r.conErrores} con arreglos · ${r.errores} errores\n`;
  out += '─'.repeat(46) + '\n\n';
  S.clips.forEach(c => {
    const errs = erroresDe(c.id).sort((a, b) => a.t - b.t);
    if (!errs.length && !c.nota) return;
    out += `CLIP ${String(c.num).padStart(2, '0')} — ${c.titulo}\n`;
    if (c.srtArchivo) out += `archivo: ${c.srtArchivo}\n`;
    if (c.nota) out += `nota: ${c.nota}\n`;
    errs.forEach(e => {
      out += `  ${e.tc}  [${etiquetaTipo(e)}]${e.gravedad === 'alta' ? ' (!)' : ''}\n`;
      if (e.dice) out += `        dice: ${e.dice}\n`;
      if (e.debe) out += `        debe: ${e.debe}\n`;
      if (e.nota) out += `        ${e.nota}\n`;
    });
    out += '\n';
  });
  return out;
}

/* ═════════════════ 12 · REGISTRO ═════════════════ */

function leerRegistro() {
  try { return JSON.parse(localStorage.getItem(LS_REGISTRO) || '[]'); }
  catch (e) { return []; }
}
function escribirRegistro(arr) {
  try { localStorage.setItem(LS_REGISTRO, JSON.stringify(arr)); return true; }
  catch (e) { toast('El navegador no tiene espacio para guardar más registros', 'mal'); return false; }
}

function archivarEnRegistro(descargarTambien) {
  if (!S.proyecto) return;
  const datos = serializar();
  const reg = leerRegistro();
  const i = reg.findIndex(x => x.proyecto && x.proyecto.id === S.proyecto.id);
  if (i >= 0) reg[i] = datos; else reg.unshift(datos);
  escribirRegistro(reg.slice(0, 60));
  if (descargarTambien) descargar(nombreArchivo('json'), JSON.stringify(datos, null, 2), 'application/json');
  toast('Guardado en el registro', 'ok');
}

function pintarRegistro() {
  const reg = leerRegistro();
  const cont = $('#reg-lista');
  if (!reg.length) {
    cont.innerHTML = '<div class="rep-vacio"><h3>El registro está vacío</h3><p>Cuando termines una revisión, guárdala desde la pestaña <b>Reporte</b>.<br>También puedes cargar aquí archivos <code>.json</code> de revisiones anteriores.</p></div>';
    return;
  }
  cont.innerHTML = reg.map((x, i) => {
    const r = x.resumen || {};
    const p = x.proyecto || {};
    return `<div class="reg-item">
      <div class="ri-cuerpo">
        <div class="ri-tit">${esc(p.cliente || 'Sin nombre')}</div>
        <div class="ri-meta">
          <span>${esc(p.fecha || '')}</span>
          <span>revisó ${esc(p.revisor || '—')}</span>
          <span>${esc(p.estilo || '')}</span>
          <span>${new Date(x.actualizado || p.creado || Date.now()).toLocaleString('es-ES')}</span>
        </div>
      </div>
      <div class="ri-stats">
        <div class="ri-stat"><b>${r.clips || 0}</b><span>clips</span></div>
        <div class="ri-stat"><b style="color:var(--verde)">${r.aprobados || 0}</b><span>ok</span></div>
        <div class="ri-stat"><b style="color:var(--rojo)">${r.errores || 0}</b><span>errores</span></div>
      </div>
      <div class="ri-acciones">
        <button class="btn mini" data-reg-abrir="${i}">Abrir</button>
        <button class="btn mini" data-reg-html="${i}">Reporte</button>
        <button class="btn mini" data-reg-json="${i}">.json</button>
        <button class="btn mini peligro" data-reg-borrar="${i}">Borrar</button>
      </div>
    </div>`;
  }).join('');
}

function cargarDatos(datos, avisar) {
  if (!datos || datos.formato !== 'revisor-esencia-v1') { toast('Ese archivo no es un registro válido', 'mal'); return false; }
  S.proyecto = datos.proyecto;
  S.clips = (datos.clips || []).map(c => Object.assign({ auditIgnorados: [], avisos: [] }, c));
  S.errores = datos.errores || [];
  S.actual = 0;
  S.clips.forEach(c => { c.avisos = auditar(c); });
  document.documentElement.style.setProperty('--ambar', COLOR_ESTILO[S.proyecto.estilo] || '#ffbb38');
  pintarTodo();
  if (avisar) toast('Revisión cargada. Vuelve a arrastrar los videos si quieres verlos.', 'ok');
  return true;
}

/* ═════════════════ 13 · DEMO ═════════════════ */

function cargarDemo() {
  const docDemo = `CLIP 01 — Dejé la educación y encontré el propósito
Historia / conexión emocional  ·  Inicio — Bloque 1 / P01  ·  Estándar 45-75s
A) Frases a cortar — en orden de aparición (fiel a la transcripción)
[0:49]  Pues renunciar a mi carrera de profesora de educación infantil
B) Orden final del vídeo
1.  Renunciar a mi carrera de profesora de educación infantil para dirigir la correduría fue realmente un regalo.
2.  Porque al final he visto desde pequeña todo el trabajo que había detrás de esta empresa familiar.
C) Título
Dejé la educación y encontré el propósito

CLIP 02 — La vimos venir dos años antes que todos
Historia / conexión emocional  ·  Inicio — Bloque 6 / P03  ·  Estándar 45-75s
B) Orden final del vídeo
1.  La crisis del 2008 nos afectó muchísimo, estábamos muy especializados en construcción.
2.  Pero te diré algo: nosotros empezamos a detectarlo dos años antes.
C) Título
La vimos venir dos años antes que todos`;

  const srt1 = `1
00:00:00,000 --> 00:00:02,400
Renunciar a mi carrera de

2
00:00:02,400 --> 00:00:05,100
profesora de **educacion** infantil

3
00:00:05,100 --> 00:00:07,900
para dirigir la correduría

4
00:00:07,900 --> 00:00:10,500
fue realmente un **regalo**

5
00:00:10,500 --> 00:00:13,800
porque al final he visto desde pequeña

6
00:00:13,800 --> 00:00:17,200
todo el trabajo que habia detrás de esta empresa`;

  const srt2 = `1
00:00:00,000 --> 00:00:03,200
La **crisis** del 2008 nos afectó muchísimo

2
00:00:03,200 --> 00:00:06,400
estábamos muy especializados en construcción

3
00:00:09,900 --> 00:00:12,800
pero te diré algo nosotros empezamos

4
00:00:12,800 --> 00:00:15,600
a **detectarlo** dos años antes`;

  M.guion = { archivo: 'ejemplo_de_prueba.docx', clips: parsearGuion(docDemo) };
  M.srts = { 1: { nombre: 'reel01.srt', lineas: parsearSRT(srt1) }, 2: { nombre: 'reel02.srt', lineas: parsearSRT(srt2) } };
  $('#in-cliente').value = $('#in-cliente').value || 'Ejemplo de prueba';
  $('#in-revisor').value = $('#in-revisor').value || 'Modo demo';
  pintarResumenDoc(); pintarResumenSrt(); revisarMontaje();
  toast('Ejemplo cargado. Pulsa «Empezar la revisión».', 'ok');
}

/* ═════════════════ 14 · EVENTOS ═════════════════ */

function conectarEventos() {

  /* — pestañas — */
  $$('.pest').forEach(p => p.addEventListener('click', () => { if (!p.disabled) irA(p.dataset.vista); }));

  /* — montaje — */
  conectarDrop('drop-doc', 'input-doc', recibirDoc, f => /\.docx$/i.test(f.name));
  conectarDrop('drop-srt', 'input-srt', recibirSrt, f => /\.(srt|vtt)$/i.test(f.name));
  conectarDrop('drop-video', 'input-video', recibirVideo, f => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name));
  $('#btn-pegado-doc').addEventListener('click', recibirDocPegado);
  $('#in-cliente').addEventListener('input', revisarMontaje);
  $('#btn-empezar').addEventListener('click', empezarRevision);
  $('#btn-demo').addEventListener('click', cargarDemo);
  $('#in-fecha').value = new Date().toISOString().slice(0, 10);

  /* — lista de clips — */
  $('#clips-scroll').addEventListener('click', e => {
    const it = e.target.closest('.clip-item');
    if (!it) return;
    S.actual = parseInt(it.dataset.i, 10);
    pintarLista(); pintarClip();
  });
  $('#buscar-clip').addEventListener('input', e => { S.busqueda = e.target.value; pintarLista(); });
  $$('.chip').forEach(c => c.addEventListener('click', () => {
    $$('.chip').forEach(x => x.classList.remove('activa'));
    c.classList.add('activa');
    S.filtro = c.dataset.filtro;
    pintarLista();
  }));

  /* — navegación de clips — */
  const mover = d => {
    const n = S.actual + d;
    if (n < 0 || n >= S.clips.length) return;
    S.actual = n; pintarLista(); pintarClip();
  };
  $('#btn-anterior').addEventListener('click', () => mover(-1));
  $('#btn-siguiente').addEventListener('click', () => mover(1));

  const marcarEstado = est => {
    const c = clipActual(); if (!c) return;
    c.estado = c.estado === est ? 'pendiente' : est;
    pintarTodo(); guardarSesion();
    toast(c.estado === 'aprobado' ? 'Clip aprobado ✓' : c.estado === 'rehacer' ? 'Marcado para arreglar' : 'Marcado como pendiente');
  };
  $('#btn-aprobar').addEventListener('click', () => marcarEstado('aprobado'));
  $('#btn-rehacer').addEventListener('click', () => marcarEstado('rehacer'));

  $('#nota-clip').addEventListener('input', e => {
    const c = clipActual(); if (!c) return;
    c.nota = e.target.value; guardarSesion();
  });

  /* — auditoría — */
  $('#auditoria-lista').addEventListener('click', e => {
    const tcEl = e.target.closest('.ai-tc');
    if (tcEl) { irASegundo(parseFloat(tcEl.dataset.t)); return; }
    const btn = e.target.closest('.ai-btn');
    if (!btn) return;
    const c = clipActual();
    if (btn.dataset.accion === 'anotar') anotarAviso(btn.dataset.aviso);
    else {
      if (!c.auditIgnorados.includes(btn.dataset.aviso)) c.auditIgnorados.push(btn.dataset.aviso);
      pintarAuditoria(c); pintarLineas(c, erroresDe(c.id)); pintarLista(); guardarSesion();
    }
  });
  $('#btn-ver-guion').addEventListener('click', () => $('#guion-panel').classList.toggle('oculto'));
  $('#btn-anotar-todo').addEventListener('click', () => {
    const c = clipActual(); if (!c) return;
    const pend = (c.avisos || []).filter(a => !c.auditIgnorados.includes(a.id));
    if (!pend.length) { toast('No hay avisos pendientes'); return; }
    pend.forEach(a => anotarAviso(a.id, true));
    pintarTodo(); guardarSesion();
    toast(`${pend.length} avisos anotados como error`, 'ok');
  });

  /* — líneas — */
  $('#lineas').addEventListener('click', e => {
    const c = clipActual(); if (!c) return;

    const tcEl = e.target.closest('.l-tc');
    if (tcEl) {
      const i = parseInt(tcEl.dataset.l, 10);
      irASegundo(c.lineas[i].inicio + (c.sync || 0));
      S.lineaRef = i;
      $$('.linea.seleccionada').forEach(x => x.classList.remove('seleccionada'));
      $('#linea-' + i).classList.add('seleccionada');
      return;
    }
    const marca = e.target.closest('.l-marca');
    if (marca) {
      const err = S.errores.find(x => x.id === marca.dataset.err);
      if (err) abrirModal(Object.assign({}, err));
      return;
    }
    const add = e.target.closest('.l-add');
    if (add) {
      const i = parseInt(add.dataset.l, 10);
      abrirModal({ linea: i, t: c.lineas[i].inicio + (c.sync || 0) });
      return;
    }
    const pal = e.target.closest('.palabra');
    if (pal) {
      const i = parseInt(pal.dataset.l, 10);
      const yaErr = erroresDe(c.id).find(x => x.linea === i && norm(x.dice) === norm(pal.dataset.p));
      if (yaErr) { abrirModal(Object.assign({}, yaErr)); return; }
      abrirModal({ linea: i, t: c.lineas[i].inicio + (c.sync || 0), dice: pal.dataset.p });
    }
  });

  /* — panel de errores del clip — */
  $('#errores-clip').addEventListener('click', e => {
    const x = e.target.closest('[data-borrar]');
    if (x) { S.errores = S.errores.filter(er => er.id !== x.dataset.borrar); pintarTodo(); guardarSesion(); return; }
    const it = e.target.closest('.ec-item');
    if (it) {
      const err = S.errores.find(er => er.id === it.dataset.err);
      if (err) { irASegundo(err.t); abrirModal(Object.assign({}, err)); }
    }
  });
  $('#btn-error-libre').addEventListener('click', () => {
    const c = clipActual(); if (!c) return;
    const v = $('#video');
    const t = v.src ? v.currentTime : 0;
    let linea = null;
    for (let i = 0; i < c.lineas.length; i++) {
      if (t >= c.lineas[i].inicio + (c.sync || 0) - 0.05 && t <= c.lineas[i].fin + (c.sync || 0) + 0.05) { linea = i; break; }
    }
    abrirModal({ linea, t, tipo: linea == null ? 'FALTA' : 'OTRO' });
  });

  /* — video — */
  const v = $('#video');
  $('#btn-play').addEventListener('click', () => { if (v.src) v.paused ? v.play() : v.pause(); });
  v.addEventListener('play',  () => { $('#btn-play').textContent = '❚❚'; });
  v.addEventListener('pause', () => { $('#btn-play').textContent = '▶'; });
  v.addEventListener('loadedmetadata', () => { const c = clipActual(); if (c) pintarErroresClip(c, erroresDe(c.id)); });
  $('#btn-atras').addEventListener('click', () => { if (v.src) v.currentTime = Math.max(0, v.currentTime - 2); });
  $('#btn-adelante').addEventListener('click', () => { if (v.src) v.currentTime += 2; });
  $('#linea-tiempo').addEventListener('click', e => {
    if (!v.src || !v.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    v.currentTime = (e.clientX - r.left) / r.width * v.duration;
  });
  $('#btn-cargar-video-clip').addEventListener('click', e => { e.stopPropagation(); $('#input-video-clip').click(); });
  $('#input-video-clip').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const c = clipActual();
    if (S.videos[c.num]) URL.revokeObjectURL(S.videos[c.num].url);
    S.videos[c.num] = { url: URL.createObjectURL(f), nombre: f.name };
    c.videoArchivo = f.name;
    cargarVideo(c); guardarSesion();
    e.target.value = '';
  });

  /* — sincronía — */
  const setSync = val => {
    const c = clipActual(); if (!c) return;
    c.sync = Math.round(val * 100) / 100;
    $('#sync-valor').value = c.sync.toFixed(2);
    V.lineaViva = -1;
    pintarLineas(c, erroresDe(c.id));
    pintarAuditoria(c);
    guardarSesion();
  };
  $('#sync-menos').addEventListener('click', () => setSync((clipActual().sync || 0) - 0.1));
  $('#sync-mas').addEventListener('click',   () => setSync((clipActual().sync || 0) + 0.1));
  $('#btn-sync-cero').addEventListener('click', () => setSync(0));
  $('#sync-valor').addEventListener('change', e => setSync(parseFloat(e.target.value) || 0));
  $('#btn-calibrar').addEventListener('click', () => {
    const c = clipActual(); if (!c) return;
    if (!v.src) { toast('Carga primero el video de este clip', 'mal'); return; }
    if (S.lineaRef == null) { toast('Haz clic en el timecode de la línea que suena en ese punto', 'mal'); return; }
    setSync(v.currentTime - c.lineas[S.lineaRef].inicio);
    toast(`Sincronizado con la línea ${S.lineaRef + 1} · desfase ${c.sync.toFixed(2)}s`, 'ok');
  });
  $('#btn-sync-todos').addEventListener('click', () => {
    const c = clipActual(); if (!c) return;
    S.clips.forEach(x => { x.sync = c.sync; });
    pintarClip(); guardarSesion();
    toast('Desfase aplicado a los ' + S.clips.length + ' clips', 'ok');
  });

  /* — modal — */
  $$('#modal-tipos .tipo').forEach(b => b.addEventListener('click', () => {
    $$('#modal-tipos .tipo').forEach(x => x.classList.remove('activa'));
    b.classList.add('activa');
    const esOtro = b.dataset.tipo === 'OTRO';
    $('#modal-otro').classList.toggle('oculto', !esOtro);
    if (esOtro) setTimeout(() => $('#mc-tipo-libre').focus(), 40);
  }));
  $('#mc-tipo-chips').addEventListener('click', e => {
    const c = e.target.closest('.chip-tipo'); if (!c) return;
    $('#mc-tipo-libre').value = c.dataset.t;
    pintarChipsTipos(c.dataset.t);
  });
  $('#mc-tipo-libre').addEventListener('input', e => pintarChipsTipos(e.target.value.trim()));
  $('#mc-tipo-libre').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); guardarError(); } });
  $$('#modal-gravedad .grav').forEach(b => b.addEventListener('click', () => {
    $$('#modal-gravedad .grav').forEach(x => x.classList.remove('activa'));
    b.classList.add('activa');
  }));
  $('#mc-guardar').addEventListener('click', guardarError);
  $('#mc-cancelar').addEventListener('click', cerrarModal);
  $('#modal-cerrar').addEventListener('click', cerrarModal);
  $('#mc-borrar').addEventListener('click', () => { if (S.modal.borrador && S.modal.borrador.id) borrarError(S.modal.borrador.id); });
  $('#modal-fondo').addEventListener('click', e => { if (e.target.id === 'modal-fondo') cerrarModal(); });
  $('#mc-debe').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); guardarError(); } });

  /* — reporte — */
  $('#btn-exp-csv').addEventListener('click', exportarCSV);
  $('#btn-exp-html').addEventListener('click', exportarHTML);
  $('#btn-exp-json').addEventListener('click', () => archivarEnRegistro(true));
  $('#btn-copiar-texto').addEventListener('click', () => {
    const t = textoPlano();
    const respaldo = () => {
      // el portapapeles moderno no existe al abrir el archivo con doble clic (file://)
      try {
        const ta = document.createElement('textarea');
        ta.value = t;
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        const ok = document.execCommand && document.execCommand('copy');
        ta.remove();
        if (ok) { toast('Copiado. Pégalo donde quieras.', 'ok'); return; }
      } catch (e) { /* seguimos al plan C */ }
      descargar(nombreArchivo('txt'), t, 'text/plain');
      toast('No se pudo copiar: descargado como .txt');
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t)
          .then(() => toast('Copiado. Pégalo donde quieras.', 'ok'))
          .catch(respaldo);
      } else respaldo();
    } catch (e) { respaldo(); }
  });

  /* — registro — */
  $('#btn-importar-registro').addEventListener('click', () => $('#input-registro').click());
  $('#input-registro').addEventListener('change', e => {
    const fs = Array.from(e.target.files || []);
    Promise.all(fs.map(f => leerTexto(f).then(t => JSON.parse(t)))).then(datos => {
      const reg = leerRegistro();
      let n = 0;
      datos.forEach(d => {
        if (d.formato !== 'revisor-esencia-v1') return;
        const i = reg.findIndex(x => x.proyecto && d.proyecto && x.proyecto.id === d.proyecto.id);
        if (i >= 0) reg[i] = d; else reg.unshift(d);
        n++;
      });
      escribirRegistro(reg);
      pintarRegistro();
      toast(n ? `${n} registro(s) cargados` : 'Ningún archivo válido', n ? 'ok' : 'mal');
    }).catch(() => toast('No se pudo leer el archivo', 'mal'));
    e.target.value = '';
  });
  $('#btn-exportar-todo').addEventListener('click', () => {
    const reg = leerRegistro();
    if (!reg.length) { toast('No hay nada que exportar', 'mal'); return; }
    descargar('HISTORIAL_REVISOR_ESENCIA_' + new Date().toISOString().slice(0, 10) + '.json',
      JSON.stringify({ formato: 'revisor-esencia-historial-v1', exportado: new Date().toISOString(), revisiones: reg }, null, 2),
      'application/json');
    toast('Historial exportado', 'ok');
  });
  $('#reg-lista').addEventListener('click', e => {
    const reg = leerRegistro();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.regAbrir != null) {
      if (cargarDatos(reg[+b.dataset.regAbrir], true)) irA('revision');
    } else if (b.dataset.regHtml != null) {
      const guardado = S.proyecto ? serializar() : null;
      cargarDatos(reg[+b.dataset.regHtml]); exportarHTML();
      if (guardado) cargarDatos(guardado);
    } else if (b.dataset.regJson != null) {
      const d = reg[+b.dataset.regJson];
      descargar(`REVISION_${limpiarNombreArchivo(d.proyecto.cliente)}_${d.proyecto.fecha}.json`, JSON.stringify(d, null, 2), 'application/json');
    } else if (b.dataset.regBorrar != null) {
      if (!confirm('¿Borrar esta revisión del registro? No se puede deshacer.')) return;
      reg.splice(+b.dataset.regBorrar, 1);
      escribirRegistro(reg); pintarRegistro(); toast('Borrado');
    }
  });

  /* — atajos — */
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.modal.abierto) { cerrarModal(); return; }
    const enCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (enCampo || S.modal.abierto) return;
    if ($('#vista-revision').classList.contains('oculto')) return;

    if (e.code === 'Space') { e.preventDefault(); if (v.src) v.paused ? v.play() : v.pause(); }
    else if (e.key === 'ArrowLeft')  { e.preventDefault(); if (v.src) v.currentTime = Math.max(0, v.currentTime - 2); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (v.src) v.currentTime += 2; }
    else if (e.altKey && e.key === 'ArrowUp')   { e.preventDefault(); mover(-1); }
    else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); mover(1); }
    else if (e.altKey && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); marcarEstado('aprobado'); }
  });

  /* — no perder trabajo — */
  window.addEventListener('beforeunload', e => {
    if (S.proyecto && S.errores.length) { e.preventDefault(); e.returnValue = ''; }
  });
}

/* ═════════════════ 15 · ARRANQUE ═════════════════ */

function arrancar() {
  conectarEventos();
  bucleVideo();

  // ¿había una sesión a medias?
  let previo = null;
  try { previo = JSON.parse(localStorage.getItem(LS_SESION) || 'null'); } catch (e) { previo = null; }
  if (previo && previo.proyecto && previo.clips && previo.clips.length) {
    const r = previo.resumen || {};
    const cuando = previo.actualizado ? new Date(previo.actualizado).toLocaleString('es-ES') : '';
    const aviso = $('#montaje-aviso');
    aviso.className = 'aviso ok';
    aviso.innerHTML = `Hay una revisión sin terminar: <b>${esc(previo.proyecto.cliente)}</b>
      (${r.clips || 0} clips, ${r.errores || 0} errores · ${esc(cuando)}).
      <button class="btn mini" id="btn-retomar" style="margin-left:8px">Retomar</button>
      <button class="btn mini fantasma" id="btn-descartar">Descartar</button>`;
    $('#btn-retomar').addEventListener('click', () => {
      if (cargarDatos(previo, true)) irA('revision');
    });
    $('#btn-descartar').addEventListener('click', () => {
      localStorage.removeItem(LS_SESION);
      aviso.className = 'aviso'; aviso.textContent = 'Falta el documento con los guiones.';
    });
  }
  habilitarPestanas();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
else arrancar();

})();
