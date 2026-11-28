# Seguridad — qué está cerrado y qué tiene que decidir Jorge

Prioridad usada en esta versión: que una clave no pueda cobrar, que no haya secretos en git, y que el piloto se pueda instalar sin un servidor. Lo que no se puede hacer bien dentro de una extensión queda escrito aquí, no escondido.

## Hecho en 0.2.0

- Se rechazan las claves secretas `sk_` y las publicables `pk_`. Solo entran Restricted Keys `rk_test_` y `rk_live_`.
- No hay ninguna clave ni ningún Payment Link en el repositorio. El que había en el código (una `pk_live_` y un enlace de Checkout) se ha quitado. **Rótala en el Dashboard de Stripe**: estuvo en git.
- Las claves viven en `chrome.storage.local`, en claro. La interfaz lo dice. El secreto de PayPal no se vuelve a pintar en el campo después de guardarlo.
- El sandbox de PayPal llama a `api-m.sandbox.paypal.com`, que es el host que Chrome permite. Antes el manifiesto apuntaba a otro host y la llamada de sandbox no podía salir.
- La página de bloqueo es el único recurso abierto a las webs. El código de las claves no lo es.
- Las descripciones que vienen de Stripe o PayPal pierden correos. No se guardan nombre, email ni tarjeta del pagador.
- Un cobro en otra moneda no suma a la meta.
- Las facturas no cobradas no abren el bloqueo salvo que se active a propósito.
- El 3% no se cobra solo. Sin Payment Link https pegado en ese navegador, el botón de pago no hace nada.

## Decisiones, por orden

1. **Rotar la `pk_live_` que estuvo en el repositorio.** Aunque una clave publicable está pensada para verse, estuvo asociada a un Payment Link real. Rótala y no la vuelvas a commitear. Hacerlo antes del piloto.
2. **PayPal en producción.** El Client Secret dentro de la extensión se puede leer. Para el piloto: solo sandbox, o la simulación. Para cobrar de verdad hace falta un backend (Cloudflare Worker, Supabase o similar) que guarde el secreto y devuelva únicamente el total del día. No hay forma segura de evitarlo solo con la extensión.
3. **Stripe Connect (OAuth).** El flujo “Conectar con Stripe” también necesita un servidor que cambie el código por una clave y la custodie. Hasta entonces el piloto usa Restricted Keys, y la pantalla lo explica. Recomendación: no prometer Connect en la ficha de la tienda.
4. **Claves `rk_live_` en el navegador.** Una restricted key de solo lectura sigue siendo un secreto: quien la copie puede leer cobros. Para el piloto pide `rk_test_` o la simulación. Si alguien insiste en live, que la clave no tenga ningún permiso de escritura y que acepte que no va cifrada.
5. **Cobro del 3% y penalización.** Hoy son una estimación y un compromiso voluntario que no se liquida solo. Un Payment Link no puede cobrar “el 3% de lo que facturaste”. Hace falta Checkout Sessions creadas en un servidor, con el importe calculado allí, y un webhook para saber que pagó. No lo actives como precio público hasta eso. La penalización no debería insistirse en el primer arranque; en esta versión no se insiste.
6. **Permiso amplio para sitios nuevos.** Los dominios de la lista inicial están declarados. Un dominio que el usuario añada pide permiso en ese momento (`optional_host_permissions` sobre `https://*/*` y `http://*/*`). La Chrome Web Store va a preguntar por ese permiso. Alternativa, si la revisión se queja: no permitir dominios libres y dejar solo la lista fija.
7. **La página de bloqueo es visible para cualquier web** (`web_accessible_resources` con `<all_urls>`). Hace falta para poder redirigir un dominio que el usuario añada. Solo está la página de bloqueo, sin claves. Si se quita `<all_urls>`, los dominios nuevos no mostrarían la página.
8. **Cifrar `chrome.storage.local`.** Chrome no cifra ese almacén para el usuario. Una contraseña local solo molesta y no protege frente a quien ya puede abrir el perfil. No lo haría salvo que aparezca un backend.

## Qué no hace esta versión

No hay cuenta de FocusRevenue, no hay telemetría nuestra, no hay webhook, no hay cobro automático y no se publica en la tienda.
