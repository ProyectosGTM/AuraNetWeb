/**
 * Descarga los códigos de respaldo del segundo factor como archivo .txt.
 * Se usa al activar el segundo factor y al regenerar los códigos desde el perfil.
 */
export function descargarCodigosRespaldo(codigos: string[], usuario?: string | null): void {
  if (!codigos?.length) return;
  const ahora = new Date();
  const fecha = ahora.toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' });
  const lineas = [
    'AuraNet - Códigos de Respaldo del Segundo Factor',
    '================================================',
    usuario ? `Usuario: ${usuario}` : null,
    `Generados: ${fecha}`,
    '',
    'Usa uno de estos códigos si no tienes tu teléfono a la mano.',
    'Cada código sirve una sola vez. Guarda este archivo en un lugar seguro.',
    '',
    ...codigos.map((c, i) => `${String(i + 1).padStart(2, ' ')}. ${c}`),
    '',
  ].filter((l) => l !== null) as string[];

  // BOM para que los acentos se vean bien en el Bloc de notas
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dia = ahora.toISOString().slice(0, 10);
  a.href = url;
  a.download = `auranet-codigos-respaldo-${dia}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
