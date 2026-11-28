# FocusRevenue

Extensión de Chrome (Manifest V3) que bloquea las webs que eliges hasta que el dinero de hoy llega a una meta. Lee cobros de Stripe y PayPal en solo lectura, o deja anotar una transferencia a mano. Cuando llegas, las webs se abren solas. Si hay una urgencia, hay una pausa de 5, 10 o 20 minutos.

Versión de este piloto: **0.2.0**. No está publicada en la Chrome Web Store.

## Instalar para el piloto

Hace falta Chrome, Brave o Edge. Node 18+ solo si vas a ejecutar los tests o generar el zip.

### Opción A — carpeta descomprimida

1. Clona o descarga este repositorio y quédate en la rama del piloto.
2. Abre `chrome://extensions` (en Brave, `brave://extensions`; en Edge, `edge://extensions`).
3. Activa **Modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y elige la carpeta del repositorio (la que contiene `manifest.json`).
5. Al instalarse se abre la configuración. Son cuatro pasos: qué hace, meta del día, cuentas (puedes saltarlas) y sitios.

### Opción B — zip

```bash
npm run package
```

Eso crea `dist/focus-revenue-blocker-0.2.0.zip`. Descomprímelo y carga esa carpeta con **Cargar descomprimida**. No cargues el zip directamente: Chrome pide la carpeta.

## Conectar Stripe y PayPal sin pegar una clave peligrosa

La extensión no tiene servidor. Las claves se quedan en este navegador, **sin cifrar**. No las subas a git.

**Stripe.** En el Dashboard, modo test, crea una Restricted Key con lectura de Charges y Balance. Tiene que empezar por `rk_test_`. No pegues una clave `sk_` (secreta) ni una `pk_` (publicable): la primera puede cobrar, la segunda no puede leer cobros, y las dos se rechazan o no sirven. Puedes conectar más de una cuenta. Stripe Connect (el botón de “conectar con Stripe”) necesita un backend; esta versión no lo trae.

**PayPal.** Crea una app REST en el sandbox de developer.paypal.com con permiso de Transaction Search. El Client Secret queda visible para quien use este navegador. No uses una app Live en el piloto. Para producción hace falta un servidor que guarde el secreto y le devuelva a la extensión solo el total del día.

**Sin claves, para ver el flujo.** En el paso de cuentas (o en Ajustes → Cuentas):

- Stripe: `rk_test_mock_ok` simula 80 € de hoy. `rk_test_mock_extra` simula otros 25 €. `rk_test_mock_error` muestra un error.
- PayPal, con sandbox marcado: Client ID `mock_paypal` y secreto `mock_paypal_secret` simulan 40 €.

La pantalla dice que es una simulación y no llama a Stripe ni a PayPal. Esos cobros no son dinero real.

Un cobro anotado a mano (transferencia, Bizum, efectivo) sí cuenta. Una factura emitida y no cobrada no abre el bloqueo, salvo que actives esa opción en Cuentas.

## Cómo se usa

El bloqueo empieza a las 08:00 (se cambia en Sitios). Antes de esa hora las webs siguen abiertas. LinkedIn viene apagado. Al llegar a la meta, o durante una pausa, las reglas se quitan. Al día siguiente el contador vuelve a cero; el dinero de ayer no cuenta.

La referencia del 3% es solo un número. No se cobra sola. El botón de pago permanece apagado hasta que pegues un Payment Link https en este navegador, y ese enlace tiene el importe fijo de Stripe, no el 3% calculado.

## Piloto cerrado

Lee [docs/PILOTO.md](docs/PILOTO.md). No publiques la extensión ni pidas dinero todavía. Las decisiones que quedan abiertas están en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

## Tests

```bash
npm test
npm install
npx playwright install chromium
npm run test:e2e
```

El recorrido de extremo a extremo usa el Chromium de Playwright (Chrome for Testing). El Chrome de marca reciente ignora `--load-extension`.

`npm test` no llama a internet. Si en el entorno existe `STRIPE_RESTRICTED_TEST_KEY` con una `rk_test_`, el test de pagos comprueba esa clave contra la API real y no la escribe en disco.

La vista previa estática (no aplica reglas de red) es `npm run preview` y `http://localhost:3000/test-preview/`.

## Chrome Web Store

Todavía no. La lista de permisos, la política de privacidad y lo que falta para publicar está en [docs/TIENDA_CHROME.md](docs/TIENDA_CHROME.md).

## Licencia

MIT. Contacto: Jorge Morado (`jorge@morado.one`).
