# Chrome Web Store — todavía no publicar

Lista para cuando el piloto cerrado haya terminado. No subas el zip a la tienda con esta versión.

## Antes de enviar la ficha

- Política de privacidad en una URL **https pública**. El texto está en `docs/privacy.html`. GitHub Pages del repo (`homepage_url` del manifiesto) sirve si esa página está publicada y coincide con lo que hace la extensión. Hoy el manifiesto apunta a `https://moradotheone.github.io/focus-revenue-blocker/`.
- Un correo de contacto que leas (el de la política: `jorge@morado.one`).
- Icono 128 y capturas de 1280×800 del popup, de los ajustes y de la página de bloqueo. En `docs/` hay assets antiguos; conviene sustituirlos por las capturas del piloto 0.2.0, que ya no muestran una clave.
- Categoría: productividad. Un solo propósito: bloquear sitios elegidos hasta cumplir una meta de ingresos del día.
- No digas que trata el TDAH ni que es una herramienta clínica. No prometas el cobro automático del 3%.

## Justificación de permisos

| Permiso | Por qué |
| --- | --- |
| `storage` | Meta, sitios, cobros del día y claves que el usuario pega. Solo en el dispositivo. |
| `declarativeNetRequest` | Redirigir el documento principal de esos sitios a la página de bloqueo, y quitar las reglas al cumplir la meta. |
| `alarms` | Pasar el día, cerrar la pausa y volver a leer Stripe/PayPal cada 15 minutos. |
| `tabs` | Abrir la configuración al instalar y desde el popup. No lee el historial. |
| Host `api.stripe.com`, `api-m.paypal.com`, `api-m.sandbox.paypal.com` | Leer cobros. No hay otro servidor. |
| Host de la lista inicial (YouTube, X, Instagram, Reddit, TikTok, Facebook, Twitch) | Sin ese permiso Chrome no deja redirigir esas peticiones. |
| `optional_host_permissions` `https://*/*` y `http://*/*` | Solo si el usuario añade un dominio que no está en la lista. Se pide en el momento, con un gesto suyo. |

`web_accessible_resources` solo incluye `blocked.html`, su CSS y su JS, porque la redirección tiene que poder abrir esa página. No incluye las librerías donde están las claves.

## Declaración de datos (el formulario de la tienda)

- Datos de autenticación: la Restricted Key y, si el usuario la pone, el secreto de PayPal. Uso: leer sus cobros. No salen de su navegador hacia nosotros. No se venden.
- Información financiera: importes, moneda, fecha e id de la transacción. No nombres, no emails, no tarjetas de sus clientes.
- No se recoge historial de navegación. No hay cuenta. No hay analítica nuestra.
- El pago a Jorge, si algún día existe, ocurre en Stripe Checkout, no en la extensión.

## Motivos habituales de rechazo a vigilar

- Un permiso de host opcional sobre cualquier https. Ten preparada la frase de la tabla. Si piden recortarlo, deja solo la lista fija.
- Decir que las claves “van cifradas”. No es verdad. La ficha y la política tienen que decir que están en local y en claro.
- Un propósito distinto del bloqueo (cobrar una penalización, por ejemplo) dentro de la misma ficha. Sácalo de la descripción pública hasta que haya backend.
- La clave `pk_live_` que estuvo en el código. No debe volver a aparecer en el paquete. `npm run package` falla si el zip contiene `pk_live_`.

## Paquete

`npm run package` genera `dist/focus-revenue-blocker-0.2.0.zip` con `manifest.json`, `icons/` y `src/`. Eso es lo que se subiría. No lo subas todavía.
