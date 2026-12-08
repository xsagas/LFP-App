# Modelo de datos canónico — LFP App

Este documento define cómo agregar o actualizar impresoras/modelos sin tocar la lógica de la app.

## Fuente de verdad

- **Datos comerciales**: `data.js` (`window.PRICELIST_MODELS`)
- **Normalización/compatibilidad**: `model.js` (`window.PriceListModel`)
- **Perfiles técnicos TCO** (modos, consumo, energía, cabezales, papeles): `simulador-tco/catalogo-pricelist.js` (`TCO_MODEL_DEFAULTS`). El único default global son las unidades (`unidad: 'm²'`, `unidad_velocidad: 'm²/h'`, `unidad_consumo: 'ml/m²'`); el resto debe definirse por equipo.

La app normaliza datos legacy (`printer_price`, `plans`, `ink_discount`, `price`) al modelo canónico en runtime, pero **los datos nuevos deben escribirse en formato canónico**.

## Plantilla de modelo nuevo

```js
{
  id: 'surecolor-nuevo',              // estable, único, kebab-case
  name: 'Epson SureColor Nuevo',
  category: 'Textile',                // usada por filtros del sidebar
  net_price_usd: 0,                   // canal/costo (solo lectura en UI)
  "markup_%": 0,                      // margen % (canónico interno: markup_pct)
  tco: true,                          // true/false: habilita "Simular Costos" y el equipo en TCO
  base_price_usd: 0,                  // PVP base USD
  fair_price_usd: 0,                  // opcional, 0 si no aplica
  variants: [                         // opcional; si se omite, se crea variante Base implícita
    {
      id: 'base',                     // estable dentro del modelo
      plan: '1 year',                 // título corto del plan/cobertura
      label: 'Base',                  // etiqueta visible
      price_usd: null,                // null = hereda base_price_usd
      ink_discount_pct: 0,            // 0..100
      notes: '',                      // opcional
      is_default: true
    }
  ],
  inks: [
    {
      id: 'tinta-principal',          // estable
      name: 'Tinta ...',
      price_usd: 0,
      capacity_ml: 0
    }
  ],
  inks_sku: [                         // opcional; lista de SKU por capacidad (botón "Lista")
    {
      id: '700',                      // estable dentro del modelo
      tag: '700ml',                   // etiqueta del grupo / chip de filtro
      inks: [
        { SKU: 'T50L220', color: 'C' } // color = clave de colors.js (C, M, Y, K, Mk, Pk, R…)
      ]
    }
  ],
  accesories: [                       // opcional (se normaliza también accessories)
    { id: 'acc-id', label: 'Accesorio', price_usd: 0, SKU: '' }
  ],
  notes: ''
}
```

## Reglas

- **IDs estables**: no cambiar `id`, `variant.id`, `ink.id` después de publicar; los overrides locales (`pl_overrides_v2`) dependen de ellos.
- **Precio efectivo de variante (PVP)**: `price_usd ?? base_price_usd`.
- **Canal / margen / PVP**: `canal = net_price_usd` (modelo, no editable en UI). `margen % = (PVP - canal) / PVP * 100 = (1 - canal/PVP) * 100` cuando `canal > 0`; por tanto `PVP = canal / (1 - margen)` y el margen debe ser menor que 100 %. El modal de edición permite ajustar margen o PVP; se persiste el **margen** en overrides (`variant.margin_pct`), no un PVP absoluto.
- **Modelos con variantes**: el canal de cada variante es su propio `variants[].price_usd` (precio base de la variante), no el `net_price_usd` del modelo. El PVP se calcula con el margen del catálogo: `PVP = price_usd / (1 - markup_%/100)`. Cada variante guarda `precio_base_usd` y `margin_pct` (inicial = `markup_%`) y el usuario puede ajustar ese margen por variante.
- **Simulador TCO**: `tco: true` (o `'true'`) habilita el botón `Simular Costos` y la ruta `#tco/<modelId>`. Con `false`/ausente, el botón no se muestra, la ruta cae en la ficha del producto y el modelo se excluye del catálogo TCO. Se normaliza a `tco_enabled` (booleano). Un objeto `tco: { ... }` sigue usándose como configuración técnica opcional del perfil TCO.
- **Descuento efectivo**: `ink_discount_pct` clamp 0..100, default 0.
- **Sin variantes**: omitir `variants` crea una variante implícita `Base`.
- **Overrides**: el editor guarda en `localStorage` por ID estable; migra automáticamente desde `pl_overrides_v1` (label/nombre) cuando es posible.
- **TCO**: el simulador usa la variante seleccionada (`#tco/<modelId>/<variantId>`), pasando `valor_equipo` y `dto_tinta_pct` al motor de cálculo.
- **Equipo activo en TCO**: el simulador se monta con un catálogo de un solo equipo (el modelo que se está revisando) y no muestra selector de equipo. Los campos del modal de uso de tinta se derivan de `ink_skus`.

## Actualización de precios y overrides

- **`data.js` es network-first**: el Service Worker intenta la red primero (timeout ~3.5 s) y cae al caché si no hay conexión. Publicar precios nuevos no exige subir `CACHE_NAME`.
- **Huella de precios**: al abrir la app y al volver a primer plano se compara `pricingSignature()` (`model.js`) del catálogo cargado contra `data.js` publicado. Si cambia, aparece el aviso **“Precios actualizados en el catálogo”** con el botón **Recargar**.
- **El canal manda**: `net_price_usd` siempre se toma del catálogo y nunca se guarda en overrides.
- **El PVP se guarda como margen**: `overrides[modelId].variants[variantId].margin_pct`. Al cambiar el canal (o el precio base de la variante), el PVP se recalcula con `base / (1 - margen)`. Los overrides con la fórmula anterior (margen sobre canal) se convierten automáticamente al cargar y se marcan con `formula: 2`.
- **Tintas**: el override guarda `source_price_usd`. Si el precio de catálogo cambia, se descarta el override (gana el catálogo). Si no cambia, se conserva el precio local.
- **Descuento de tinta**: `ink_discount_pct` siempre se conserva.
- **Limpieza**: modelos, variantes o tintas eliminados del catálogo descartan sus overrides.
- **Recargar**: si hay un Service Worker nuevo esperando, se activa con `SKIP_WAITING` y se recarga; si no, se limpia `Cache Storage` y se recarga.

## Agregar modelo nuevo (checklist)

1. Agregar objeto en `data.js`.
2. Verificar `id` único y IDs estables en variantes/tintas.
3. Si el modelo tiene `tco: true`, agregar su perfil técnico completo en `TCO_MODEL_DEFAULTS` de `simulador-tco/catalogo-pricelist.js` (tipo, modos, potencias, cabezales, vida útil, papeles, consumibles) o definirlo en `model.tco`. Solo las unidades tienen default global.
4. Subir versión de `CACHE_NAME` en `sw.js` para cambios de **código, estilos o HTML**. Los cambios de precios en `data.js` no lo requieren: se sirven network-first y la app avisa con “Precios actualizados en el catálogo”.
5. Probar: lista/búsqueda, detalle, selector de variantes, editar precios, simulador TCO, cálculo con descuento, persistencia tras recarga, offline tras actualizar SW.

## Lista de tintas / SKU (`inks_sku`)

- **Uso**: el botón `Lista` de la tarjeta `Tintas (PVP)` abre un modal con los SKU del modelo.
- **Agrupación**: cada entrada de `inks_sku` es un grupo con su `tag` (ej. `350ml`, `700ml`); el modal muestra un chip por tag para filtrar los grupos.
- **Color**: el campo `color` de cada SKU es una clave de `colors.js` (`C`, `M`, `Y`, `K`, `HDK`, `Mk`, `Pk`, `R`…). La app toma `name` y `hex` de ese catálogo para pintar el círculo y mostrar el nombre.
- **Normalización**: `model.js` expone `ink_skus` con `{ id, tag, inks: [{ sku, color }] }`, aplica `trim()` a los SKU y acepta `SKU`/`sku`.
- **Simulador TCO**: `buildTcoCatalog` copia `ink_skus` al equipo (`equipo.ink_skus`). El modal **Uso de tinta por color** crea un campo por cada color distinto (en orden de aparición) y usa el `color` para resolver el HEX de `colors.js`.
- **Costo de tinta**: el motor usa el promedio ponderado por volumen del costo por ml entre las tintas del equipo (con el descuento de la variante aplicado).
- **Costo de consumibles**: cada entrada de `consumibles` del perfil aporta `price_usd / vida_util` (costo por día, con `vida_util` en días); la suma se divide entre `horas_dia × velocidad_m2h` para obtener el costo por m².
- Si un color no existe en `colors.js`, se muestra el código como nombre y un círculo gris (`#cccccc`).

## Módulo Sustratos (catálogo global para TCO)

- **Datos base**: `sustratos.js` (`window.PRICELIST_SUBSTRATES`) — catálogo de solo lectura usado por TCO.
- **Integración TCO**: `buildTcoCatalog(..., { sustratos })` mapea sustratos activos a `equipo.papeles`; el simulador usa `costo/(ancho*longitud)` como costo base por m².
- **Prioridad**: si el perfil del equipo (`TCO_MODEL_DEFAULTS` o `model.tco`) define `papeles`, esos se usan en el selector “Sustrato / Papel”. El catálogo global de `sustratos.js` es el fallback para equipos sin `papeles` definidos.

Campos por sustrato:

```js
{
  id: 'sustrato-generico',   // estable
  categoria: 'General',
  nombre: 'Sustrato genérico',
  longitud_m: 50,
  ancho_m: 1.52,
  precio_usd: 60,
  desperdicio_pct: 3         // opcional, 0..99.99, default 0
}
```

- **Costo/m² derivado**: `precio_usd / (ancho_m * longitud_m)`.
- Si el equipo no define `papeles`, el adaptador TCO usa el catálogo global activo. Si ambos están vacíos, `equipo.papeles` queda vacío y el selector muestra `—`.

## Compatibilidad legacy aceptada por el normalizador

- `printer_price` -> `base_price_usd`
- `fair_price` -> `fair_price_usd`
- `plans[]` -> `variants[]`
- `plan.price` -> `variant.price_usd`
- `plan.ink_discount` -> `variant.ink_discount_pct`
- `ink.price` -> `ink.price_usd`
