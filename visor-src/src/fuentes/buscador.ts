// buscador.ts — panel DOM para buscar modelos en fuentes ajenas y abrirlos en estéreo.
// La licencia del Smithsonian se verifica en el volcado Open Access: no se pide ninguna clave.
import { tamanoPorHead, type Adaptador, type Fetch } from './adaptador';
import { admitido, evaluarLicencia, type Veredicto } from './compuerta';
import { nombreLicencia } from './externo';
import type { ResultadoNormalizado } from './resultado';
import { consultaParaFuente, ordenarPorPuntaje } from './ranking';

export interface OpcionesBuscador {
  adaptadores: Adaptador[];
  abrir: (r: ResultadoNormalizado) => Promise<unknown>;
  /** Para completar el tamaño por HEAD cuando la fuente no lo trae en la búsqueda. */
  fetch?: Fetch;
}

import { FUENTES_FEDERADAS as FUENTES, aJsonl, enlaceCanonico, nombreDeFuente } from './federacion';

function tamanoLegible(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'tamaño no informado por la fuente';
  const mb = bytes / (1024 * 1024);
  return `${mb.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

function textoDeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Monta el botón fijo y el panel lateral. Se puede llamar una sola vez por documento. */
export function montarBuscador(op: OpcionesBuscador): void {
  if (document.getElementById('buscador-boton')) return;

  const boton = document.createElement('button');
  boton.id = 'buscador-boton';
  boton.type = 'button';
  boton.className = 'chip';
  boton.textContent = 'Fuentes ajenas';
  boton.setAttribute('aria-expanded', 'false');
  boton.setAttribute('aria-controls', 'buscador');

  const panel = document.createElement('aside');
  panel.id = 'buscador';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Buscador de fuentes ajenas');
  panel.innerHTML = `
    <header class="buscador-cabecera">
      <h2>Fuentes ajenas</h2>
      <button type="button" class="buscador-cerrar" aria-label="Cerrar el buscador">×</button>
    </header>
    <div class="buscador-controles">
      <label class="buscador-busqueda">
        <span class="sr">Buscar modelos</span>
        <input id="buscador-consulta" type="search" placeholder="Buscar modelos…" autocomplete="off" />
      </label>
      <button type="button" class="chip" id="buscador-buscar">Buscar</button>
    </div>
    <fieldset class="buscador-fuentes">
      <legend>Fuentes</legend>
      ${FUENTES.map((f) => `<label><input type="checkbox" value="${f.id}"${f.activa ? ' checked' : ''} /> ${f.nombre}</label>`).join('')}
    </fieldset>
    <p class="buscador-resumen" id="buscador-resumen" role="status"></p>
    <p class="buscador-acciones"><button type="button" class="chip" id="buscador-exportar" disabled>Exportar JSONL</button></p>
    <ul class="buscador-lista" id="buscador-lista"></ul>
    <p class="buscador-error" id="buscador-error" hidden></p>`;

  document.body.append(boton, panel);

  const consulta = panel.querySelector<HTMLInputElement>('#buscador-consulta')!;
  const lista = panel.querySelector<HTMLUListElement>('#buscador-lista')!;
  const resumen = panel.querySelector<HTMLElement>('#buscador-resumen')!;
  const error = panel.querySelector<HTMLElement>('#buscador-error')!;
  const cerrarBoton = panel.querySelector<HTMLButtonElement>('.buscador-cerrar')!;
  const buscarBoton = panel.querySelector<HTMLButtonElement>('#buscador-buscar')!;
  const exportarBoton = panel.querySelector<HTMLButtonElement>('#buscador-exportar')!;
  let ultimos: { consulta: string; resultados: ResultadoNormalizado[] } = { consulta: '', resultados: [] };
  exportarBoton.addEventListener('click', () => {
    if (!ultimos.resultados.length) return;
    const blob = new Blob([aJsonl(ultimos.resultados)], { type: 'application/x-ndjson' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `estereoscop-ia-resultados-${ultimos.consulta.trim().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) || 'busqueda'}.jsonl`;
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  });

  function mostrarError(texto: string): void {
    error.textContent = texto;
    error.hidden = !texto;
  }

  function abrirPanel(): void {
    panel.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    consulta.focus();
  }

  function cerrarPanel(): void {
    panel.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    boton.focus();
  }

  boton.addEventListener('click', () => (panel.hidden ? abrirPanel() : cerrarPanel()));
  cerrarBoton.addEventListener('click', cerrarPanel);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !panel.hidden) {
      ev.preventDefault();
      cerrarPanel();
    }
  });

  function chipDe(veredicto: Veredicto, r: ResultadoNormalizado): { texto: string; clase: string } {
    if (veredicto.decision === 'excluido') return { texto: `Excluido: ${veredicto.motivo}`, clase: 'excluido' };
    if (veredicto.decision === 'solo_fuente') return { texto: 'No comercial · desde la fuente', clase: 'solo-fuente' };
    return { texto: nombreLicencia(r), clase: 'libre' };
  }

  function filaResultado(r: ResultadoNormalizado, veredicto: Veredicto): HTMLLIElement {
    const li = document.createElement('li');
    li.className = `buscador-item${admitido(veredicto) ? '' : ' excluido'}`;

    // El cuadro siempre muestra algo: un ícono neutro de fondo y, encima, la miniatura de la fuente si existe y carga.
    const miniatura = document.createElement('div');
    miniatura.className = 'buscador-miniatura';
    miniatura.dataset.fuente = r.fuente;
    miniatura.title = r.miniatura ? '' : 'La fuente no trae miniatura';
    if (r.miniatura) {
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('load', () => miniatura.classList.add('cargada'));
      img.addEventListener('error', () => { img.remove(); miniatura.title = 'La miniatura de la fuente no cargó'; });
      img.src = r.miniatura;
      miniatura.append(img);
    }

    const datos = document.createElement('div');
    datos.className = 'buscador-datos';
    const titulo = document.createElement('h3');
    titulo.textContent = r.titulo;
    const meta = document.createElement('p');
    meta.className = 'buscador-meta';
    meta.textContent = `${r.tipo === 'foto_estereo' ? 'Foto estéreo · ' : ''}${nombreDeFuente(r.fuente)} · ${tamanoLegible(r.tamano_bytes)}`;
    if (r.tamano_bytes === null && r.url_archivo && op.fetch) {
      meta.textContent = `${nombreDeFuente(r.fuente)} · tamaño: consultando…`;
      pendientesTamano.push({ r, meta });
    }
    const chip = document.createElement('span');
    const c = chipDe(veredicto, r);
    chip.className = `buscador-chip ${c.clase}`;
    chip.textContent = c.texto;
    datos.append(titulo, meta, chip);

    if (admitido(veredicto)) {
      const abrirBoton = document.createElement('button');
      abrirBoton.type = 'button';
      abrirBoton.className = 'chip buscador-ver';
      abrirBoton.textContent = 'Ver en estéreo';
      abrirBoton.addEventListener('click', async () => {
        abrirBoton.disabled = true;
        abrirBoton.textContent = 'Abriendo…';
        mostrarError('');
        try {
          await op.abrir(r);
          cerrarPanel();
        } catch (e) {
          mostrarError(textoDeError(e));
        } finally {
          abrirBoton.disabled = false;
          abrirBoton.textContent = 'Ver en estéreo';
        }
      });
      datos.append(abrirBoton);
    }
    const enlace = document.createElement('a');
    enlace.className = 'buscador-enlace';
    enlace.href = enlaceCanonico(r);
    enlace.textContent = 'Enlace directo';
    enlace.title = 'Enlace público canónico a este resultado en el visor (se puede copiar o guardar)';
    datos.append(enlace);

    li.append(miniatura, datos);
    return li;
  }

  let secuenciaBusqueda = 0;
  let pendientesTamano: { r: ResultadoNormalizado; meta: HTMLElement }[] = [];
  let controlTamanos: AbortController | null = null;

  /** HEAD de a tres; si la fuente no da Content-Length con CORS, queda «no informado». */
  async function completarTamanos(secuencia: number): Promise<void> {
    const cola = pendientesTamano; pendientesTamano = [];
    controlTamanos?.abort(); const control = new AbortController(); controlTamanos = control;
    const trabajador = async (): Promise<void> => {
      for (let x = cola.shift(); x; x = cola.shift()) {
        const plazo = setTimeout(() => control.abort(), 15000);
        const bytes = await tamanoPorHead(op.fetch!, x.r.url_archivo!, control.signal);
        clearTimeout(plazo);
        if (secuencia !== secuenciaBusqueda) return;
        if (bytes !== null) x.r.tamano_bytes = bytes;
        x.meta.textContent = `${nombreDeFuente(x.r.fuente)} · ${tamanoLegible(bytes)}${bytes !== null ? ' (según la fuente)' : ''}`;
      }
    };
    await Promise.all([trabajador(), trabajador(), trabajador()]);
  }

  async function buscar(): Promise<void> {
    const seleccionadas = [...panel.querySelectorAll<HTMLInputElement>('.buscador-fuentes input')]
      .filter((c) => c.checked)
      .map((c) => c.value);
    if (seleccionadas.length === 0) {
      mostrarError('Elegí al menos una fuente.');
      return;
    }

    const miSecuencia = ++secuenciaBusqueda;
    buscarBoton.disabled = true;
    resumen.textContent = 'Buscando…';
    lista.replaceChildren();
    pendientesTamano = []; controlTamanos?.abort();
    mostrarError('');

    const texto = consulta.value; // la consulta de esta búsqueda, aunque se edite el campo mientras tanto
    const encontrados: ResultadoNormalizado[] = [];
    const errores: string[] = [];
    // Estado de commons-fotos por separado: si tildaron la fuente de fotos estéreo, si su
    // adaptador falló y cuántos resultados trajo, para decidir el mensaje de vacío.
    const commonsFotosSeleccionada = seleccionadas.includes('commons-fotos');
    let commonsFotosFallo = false;
    let commonsFotosResultados = 0;
    await Promise.all(seleccionadas.map(async (id) => {
      const adaptador = op.adaptadores.find((a) => a.id === id);
      if (!adaptador) return;
      try {
        const rs = await adaptador.buscar(consultaParaFuente(texto));
        if (id === 'commons-fotos') commonsFotosResultados = rs.length;
        encontrados.push(...rs);
      } catch (e) {
        if (id === 'commons-fotos') commonsFotosFallo = true;
        errores.push(`${adaptador.nombre}: ${textoDeError(e)}`);
      }
    }));

    if (miSecuencia !== secuenciaBusqueda) return; // una búsqueda más nueva ya tomó el panel
    const ordenados = ordenarPorPuntaje(encontrados, texto, (r) => r.titulo, (r) => [r.id, r.pedagogico?.descripcion]);
    const evaluados = ordenados.map((r) => ({ r, veredicto: evaluarLicencia(r.licencia, { ficcion_comercial: r.ficcion_comercial }) }));
    const sePueden = evaluados.filter((x) => admitido(x.veredicto)).length;
    const excluidos = evaluados.length - sePueden;
    resumen.textContent = `${evaluados.length} resultado${evaluados.length === 1 ? '' : 's'} · `
      + `${sePueden} se puede${sePueden === 1 ? '' : 'n'} ver · `
      + `${excluidos} excluido${excluidos === 1 ? '' : 's'} por licencia`;

    // Mensaje específico de fotos estéreo: commons-fotos está tildada, su búsqueda respondió
    // sin error y devolvió 0 resultados (aunque otras fuentes sí hayan traído resultados).
    const MENSAJE_FOTOS_VACIAS = 'No se encontraron fotos estéreo para esta búsqueda.';
    const fotosEsteroVacias = commonsFotosSeleccionada && !commonsFotosFallo && commonsFotosResultados === 0;
    if (evaluados.length === 0) {
      const vacio = document.createElement('li');
      vacio.className = 'buscador-vacio';
      // Si commons-fotos falló, el error se muestra en #buscador-error y acá queda el genérico.
      vacio.textContent = fotosEsteroVacias ? MENSAJE_FOTOS_VACIAS : 'Sin resultados.';
      lista.append(vacio);
    } else {
      // Aunque otras fuentes trajeron resultados, si commons-fotos volvió vacía y sin error
      // se avisa al principio de la lista, para que se vea de inmediato.
      if (fotosEsteroVacias) {
        const vacio = document.createElement('li');
        vacio.className = 'buscador-vacio';
        vacio.textContent = MENSAJE_FOTOS_VACIAS;
        lista.append(vacio);
      }
      lista.append(...evaluados.map(({ r, veredicto }) => filaResultado(r, veredicto)));
    }
    ultimos = { consulta: texto, resultados: ordenados };
    exportarBoton.disabled = ordenados.length === 0;
    if (errores.length) mostrarError(errores.join(' · '));
    buscarBoton.disabled = false;
    void completarTamanos(miSecuencia);
  }

  buscarBoton.addEventListener('click', () => void buscar());
  consulta.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void buscar();
    }
  });
}
