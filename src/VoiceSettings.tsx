import { hasDaniela, chooseDaniela, downloadRecordings } from "./recordings";
import { useEffect, useRef, useState } from "react";
import { selected, selectAlex, synthesize } from "./alex";
import { unlock } from "./storage";
export function VoiceSettings() {
  const [argentine, setArgentine] = useState(hasDaniela);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const sample = useRef<HTMLAudioElement>(null);
  const download = useRef<AbortController>(undefined);
  async function toggleDaniela() {
    sample.current?.pause();
    preview.current?.pause();
    setUnavailable(false);
    if (argentine) {
      chooseDaniela(false);
      setArgentine(false);
      return;
    }
    if (loading) {
      download.current?.abort();
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    download.current = controller;
    setLoading(true);
    unlock();
    try {
      await downloadRecordings(controller.signal);
      if (!controller.signal.aborted) {
        chooseDaniela(true);
        setArgentine(true);
      }
    } catch {
      if (!controller.signal.aborted) setUnavailable(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  const [active, setActive] = useState(selected);
  const [step, update] = useState<number>();
  const [error, report] = useState(false);
  const preview = useRef<HTMLAudioElement>(null);
  const stop = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      stop.current?.();
      download.current?.abort();
    },
    [],
  );
  function choose() {
    preview.current?.pause();
    sample.current?.pause();
    report(false);
    if (active) {
      selectAlex(false);
      setActive(false);
      return;
    }
    if (step !== undefined) {
      stop.current?.();
      update(undefined);
      return;
    }
    unlock();
    update(0);
    stop.current = synthesize(
      "",
      () => {
        chooseDaniela(false);
        setArgentine(false);
        selectAlex(true);
        setActive(true);
        update(undefined);
      },
      () => {
        report(true);
        update(undefined);
      },
      update,
    );
  }
  return (
    <>
      <section className="daniela">
        <strong>Daniela · Argentina</strong>
        <p>Escuchá cómo te explica una jugada con frases pregrabadas.</p>
        <audio
          controls
          preload="metadata"
          ref={sample}
          aria-label="Muestra de Daniela"
          src="./engine/argentina/daniela.mp3?v=8"
          onPlay={() => preview.current?.pause()}
        />
        <button
          className="primary"
          disabled={step !== undefined}
          onClick={toggleDaniela}
        >
          {argentine
            ? active
              ? "Volver a Alex"
              : "Usar la voz del dispositivo"
            : loading
              ? "Cancelar descarga"
              : "Usar a Daniela gratis"}
        </button>
        <small role="status">
          {unavailable
            ? "No se pudieron cargar las grabaciones. Probá de nuevo con conexión."
            : loading
              ? "Cargando las grabaciones…"
              : argentine
                ? "Daniela está activa en Aprender. Si falta una grabación, se usa la voz de respaldo."
                : "Descarga de unos 6 MB. Si falta una frase, se usa tu voz actual."}
        </small>
      </section>
      {(!argentine || !active) && (
        <section className="alex">
          <strong>Voz del profe · Alex</strong>
          <p>
            Escuchá una muestra en español. La voz se genera en tu dispositivo.
          </p>
          <audio
            controls
            preload="metadata"
            aria-label="Muestra de Alex"
            onPlay={() => sample.current?.pause()}
            ref={preview}
            src="./engine/alex.wav"
          />
          <button className="primary" disabled={loading} onClick={choose}>
            {active
              ? "Volver a la voz anterior"
              : step !== undefined
                ? "Cancelar"
                : "Usar a Alex gratis · 113 MB"}
          </button>
          <small role="status">
            {error
              ? "No se pudo cargar Alex. Seguís con la voz anterior."
              : active
                ? "Alex está activo. Puede tardar unos segundos en hablar. Si silenciaste al profe, tocá «Escuchar» en Aprender."
                : step !== undefined
                  ? step === 6
                    ? "Preparando la voz…"
                    : "Descargando la voz… " + step + " de 6 partes"
                  : "Se descarga al activarlo. Te conviene usar wifi."}
          </small>
        </section>
      )}
    </>
  );
}
