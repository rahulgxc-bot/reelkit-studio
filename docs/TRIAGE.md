# Triage: cómo se atienden issues y PRs

Objetivo: que nadie que abre un issue o un PR se quede sin respuesta. Una persona que recibe respuesta rápida vuelve; una que espera dos semanas, no.

## Tiempos

| Qué | Primera respuesta | Revisión |
|---|---|---|
| Issue nuevo | 48 h | — |
| PR de alguien nuevo | 48 h | 5 días |
| PR de quien ya ha aportado | 72 h | 7 días |
| Fallo de seguridad o clave filtrada | Mismo día | Mismo día |

"Primera respuesta" puede ser solo: gracias, lo miro el jueves.

## Etiquetas

| Etiqueta | Para qué |
|---|---|
| `triage` | Recién llegado, sin mirar (la ponen las plantillas). Quitarla al responder. |
| `bug` | Algo no funciona como dice la documentación. |
| `idea` | Propuesta de función. |
| `good first issue` | Menos de 1 hora, un archivo o dos, con pasos escritos. |
| `help wanted` | Más grande, pero bien definido. |
| `galeria` | Estilos de subtítulos, efectos, escenas, sonidos y géneros. |
| `i18n` | Traducciones del panel. |
| `necesita-info` | Falta la salida de `npm run doctor`, pasos o sistema. Cerrar a los 14 días sin respuesta, con un mensaje amable. |
| `duplicado`, `no-se-hara` | Cerrar enlazando el otro issue o explicando por qué en una frase. |

## Pasos para cada issue nuevo

1. ¿Es un fallo? Intenta reproducirlo. Si falta información, pide la salida de `npm run doctor` y los pasos, y pon `necesita-info`.
2. ¿Trae claves, rutas personales o vídeos de otra persona? Edítalo para borrarlos y avisa a quien lo abrió.
3. ¿Es una idea? Responde si encaja (gratis, local, sencillo para quien no programa). Si encaja y es pequeña, conviértela en `good first issue` con el formato de [ISSUES_INICIALES.md](ISSUES_INICIALES.md): contexto, archivos, pasos y "terminado cuando".
4. Quita `triage`.

## Asignar trabajo

- Quien comenta "me lo pido" se lo queda: asígnaselo y dale las gracias.
- Si en 10 días no hay PR ni comentario, pregunta con amabilidad. A los 14 días se libera.
- Una persona nueva, un `good first issue` a la vez.
- Mantén siempre al menos 5 `good first issue` abiertos y sin asignar. Cuando bajen de 5, saca más de la lista de ideas.

## Revisar un PR

1. La CI tiene que pasar (`node --test`, `revisar-publicacion` y galería al día). Si falla, explica qué falla en una frase y cómo arreglarlo.
2. Pruébalo en local con la captura o el GIF del PR al lado.
3. Para estilos, efectos y escenas: ¿se ve bien en un móvil? ¿Lleva `autor`? ¿Es determinista (sin `Math.random`, `Date` ni `setTimeout`)?
4. Para sonidos: ¿está sintetizado y no copiado de un archivo? ¿Suena suave bajo una voz?
5. Licencias: nada de fuentes, música, imágenes o efectos de sonido de terceros sin una licencia que permita redistribuir.
6. Si hay cambios pequeños (una errata, un nombre), hazlos tú con "suggested changes" o directamente en la rama si lo permite, en vez de pedir otra vuelta.
7. Al fusionar: squash con un mensaje claro y da las gracias mencionando lo que aporta. Si es su primer PR, dilo.

## Después de fusionar

- `npm run galeria` si no lo hizo la persona.
- Si es su primera aportación, añádela a la sección de agradecimientos de las notas de la siguiente versión.
- Cada mes: un post corto con lo nuevo de la galería y los nombres de quien lo hizo.

## Lo que no se acepta

- Cambios que suban vídeos o audio a un servidor sin que el usuario lo active.
- Leer credenciales o tokens de Claude, o usar la suscripción de Claude fuera de Claude Code.
- Dependencias nuevas grandes sin hablarlo antes en un issue.
- PRs generados en masa o que no se han probado.
