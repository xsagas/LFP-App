# Informe de cálculo de costos — Simulador TCO

> **Objeto del documento:** explicar, concepto por concepto, cómo el Simulador de Costos construye el **Costo Total Unitario** (`USD/m²` o `USD/Und`), indicando las fórmulas exactas, el origen de cada dato y su trazabilidad en el código.
>
> **Motor:** `simulador-tco/js/core/TCOCalculator.js` · **Entrada de datos:** `simulador-tco/js/ui/SimuladorUI.js` (`collectParams`) · **Catálogo:** `simulador-tco/catalogo-pricelist.js` + `data.js`.

---

## 1. Resumen del modelo

El costo total unitario se compone de dos bloques:

$$
\text{Costo Total Unitario} = \text{CVU} + \text{CFU}
$$

| Bloque | Significado | Naturaleza |
| :--- | :--- | :--- |
| **CVU** | Costos Variables Unitarios (`USD/m²`) | Dependen de la producción y del modo de impresión |
| **CFU** | Costos Fijos Unitarios (`USD/m²`) | Costos mensuales repartidos entre los m² producidos |

Todos los cálculos se ejecutan **en el navegador**, en USD, con precisión de punto flotante. El cambio a COP se aplica solo en la visualización (TRM), sin alterar las fórmulas.

---

## 2. Flujo de datos

```text
data.js (modelo)
  ├── inks[] ................ price_usd, capacity_ml
  ├── variants[] ............ price_usd, ink_discount_pct
  └── base_price_usd
        │
        ▼
catalogo-pricelist.js
  ├── tintas[] .............. { volumen_ml, pvp }
  ├── variantes[] ........... { pvp_equipo, dto_tinta_pct }
  ├── modos[] ............... { velocidad_m2h, consumo_ml_m2 }
  └── papeles[] ............. { costo, ancho, longitud, desperdicio_pct }
        │
        ▼
SimuladorUI.collectParams()
  ├── costo/ml = TintaService.costoMlPonderado(tintas, ..., dto)
  ├── consumo = uso por color del modal  ó  consumo del modo
  └── resto de parámetros (metros/mes, energía, fijos…)
        │
        ▼
TCOCalculator.calcularTCO(params)
  ├── detalle.*_m2  (cada fila de la tabla)
  ├── cvu_m2
  ├── costo_fijo_unitario
  └── tco_total_m2
```

---

## 3. Entradas del cálculo

| Parámetro | Origen | Valor por defecto | Se usa en |
| :--- | :--- | :--- | :--- |
| `metros_mes` | Input “Metros/mes” | `globales.metros_mes_default` = 1200 | Todos los unitarios |
| `consumo_ml_m2` | Modal de tinta por color o modo seleccionado | `modo.consumo_ml_m2` | Tinta |
| `velocidad_m2h` | Modo seleccionado | — | Energía |
| `horas_dia` | Input “Horas por día” | `globales.horas_dia_default` = 4 | Energía |
| `precio_tinta_ml` | `costoMlPonderado(tintas, dto)` | — | Tinta |
| `pct_desperdicio` | Ajuste global o perfil del equipo | `2,0 %` (ajuste) | Desperdicio de tinta |
| `desperdicio_sustrato_pct` | Papel/sustrato seleccionado | `0` | Desperdicio de sustrato |
| `valor_rollo`, `ancho_papel`, `longitud_papel` | Papel seleccionado | — | Sustrato |
| `costo_kwh` | Global | `0,23` | Energía |
| `power_print`, `power_stby` | Perfil del equipo | — | Energía |
| `consumibles[]` | Perfil del equipo (`price_usd`, `vida_util`) | `[]` | Consumibles |
| `valor_cabezal`, `num_cabezales` | Perfil del equipo | — | Uso de cabezal |
| `tiempo_cambio_meses` | Global (o `vida_util_meses`) | `36` | Uso de cabezal |
| `valor_equipo` | Variante seleccionada (`pvp_equipo`) | — | Depreciación |
| `meses_depreciacion` | Global | `60` | Depreciación |
| `costo_mo_mensual` | Global | `964,30` | Mano de obra |
| `arrendamiento_mensual` | Global | `0` | Arrendamiento |
| `pvp_coverplus` | Perfil del equipo | `0` | Servicio técnico |

> `horas_dia` define la jornada diaria y **sí interviene** en el costo de energía por m².
>
> El botón **Ajustes** del simulador permite cambiar y guardar en el navegador los valores globales de salario, arrendamiento, meses de depreciación, costo de energía y desperdicio de tinta. Los valores monetarios se capturan en la moneda activa (Usd, o Cop con la TRM del usuario) y se almacenan en Usd. Al guardar, el ajuste prevalece sobre el valor global del catálogo; el desperdicio de tinta ajustado también prevalece sobre el valor del perfil de cada equipo.
>
> El botón de **papeles** (icono de cinta) permite editar el nombre, costo del rollo, ancho, longitud y desperdicio de cada papel del equipo activo. Los cambios se guardan en el navegador, se capturan en la moneda activa y se aplican al cálculo y a la lista de sustratos.

---

## 4. Costos Variables Unitarios (CVU)

### 4.1 Tinta

#### 4.1.1 Costo por ml

El costo por ml no se captura manualmente: se deriva de las tintas del equipo (`data.js → inks[]`). Cada tinta aporta su precio y su capacidad; el descuento de la variante se aplica antes de ponderar:

$$
\text{factor} = 1 - \frac{\text{dto\_tinta\_pct}}{100}
$$

$$
\text{costoMlPonderado} = \frac{\sum_i \left(\text{pvp}_i \times \text{factor}\right)}{\sum_i \text{volumen\_ml}_i}
$$

Equivale a **costo total del set / ml totales del set**. Se ignoran las tintas con `volumen_ml = 0`.

> Este criterio reemplaza al cálculo anterior basado en el **$/ml máximo** del equipo. Para equipos con un solo set de tinta el resultado es idéntico.

**Ejemplo — SureColor T5770DR** (`inks`: T50L 700 ml a `$317,67` y T50S 350 ml a `$197,67`):

| Tinta | Precio | Capacidad | $/ml |
| :--- | ---: | ---: | ---: |
| T50L | 317,67 | 700 ml | 0,453814 |
| T50S | 197,67 | 350 ml | 0,564771 |
| **Ponderado** | **515,34** | **1050 ml** | **0,490800** |

$$
\frac{317{,}67 + 197{,}67}{700 + 350} = \frac{515{,}34}{1050} = 0{,}4908\ \text{USD/ml}
$$

#### 4.1.2 Consumo efectivo (`ml/m²`)

$$
\text{consumo} =
\begin{cases}
\sum_{\text{color}} \text{uso\_color} & \text{si el modal de tinta tiene un total} > 0 \\
\text{modo.consumo\_ml\_m2} & \text{en caso contrario}
\end{cases}
$$

El modal **Uso de tinta por color** permite definir el consumo real por color; su suma reemplaza al consumo teórico del modo. Si se cancela el modal, se descarta el consumo por color y vuelve a aplicarse el consumo del modo.

#### 4.1.3 Costo de tinta por m²

$$
\text{costoTintaM2} = \text{consumo} \times \text{costoMlPonderado}
$$

> Si el equipo no tiene tintas válidas, el costo por ml es `0` y la fila Tinta queda en `0`.

---

### 4.2 Sustrato

El precio del rollo se reparte entre su área:

$$
\text{áreaRollo} = \text{ancho} \times \text{longitud}
\qquad
\text{costoSustratoM2} = \frac{\text{valorRollo}}{\text{áreaRollo}}
$$

Si el área es `0`, el costo es `0`.

---

### 4.3 Energía

La energía se calcula por **jornada diaria**: las horas de impresión consumen `powerPrint` y las horas restantes del día consumen `powerStby`.

$$
\text{horasSleep} = \max(24 - \text{horasDia},\ 0)
$$

$$
\text{energiaDia} = \text{costoKwh} \times \text{horasSleep} \times \text{powerStby} + \text{costoKwh} \times \text{horasDia} \times \text{powerPrint}
$$

$$
\text{metrosDia} = \text{horasDia} \times \text{velocidadM2h}
\qquad
\text{costoEnergiaM2} = \frac{\text{energiaDia}}{\text{metrosDia}}
$$

Si `metrosDia = 0` (horas/día o velocidad iguales a `0`), el costo de energía es `0`.

---

### 4.4 Desperdicio de sustrato

$$
\text{costoSustratoDespM2} = \frac{\text{desperdicioSustratoPct}}{100} \times \text{costoSustratoM2}
$$

El porcentaje proviene del papel seleccionado (`papeles[].desperdicio_pct`).

---

### 4.5 Desperdicio de tinta

Es un costo **mensual** basado en la capacidad total de los envases, no en el consumo real:

$$
\text{costoDesperdicioTintaMensual} =
\left(\sum_i \text{volumen\_ml}_i\right) \times \frac{\text{pctDesperdicio}}{100} \times \text{costoMlPonderado}
$$

$$
\text{costoDesperdicioTintaM2} = \frac{\text{costoDesperdicioTintaMensual}}{\text{metrosMes}}
$$

> Es una fórmula heredada del backend original: con 4 envases de 140 ml y `pct = 1 %`, se valoriza `560 ml × 1 %` al costo/ml ponderado.

---

### 4.6 Uso de cabezal

$$
\text{costoCabezalMensual} = \frac{\text{valorCabezal} \times \text{numCabezales}}{\text{tiempoCambioMeses}}
\qquad
\text{costoCabezalM2} = \frac{\text{costoCabezalMensual}}{\text{metrosMes}}
$$

Si `tiempoCambioMeses = 0`, el costo es `0`.

---

### 4.7 Consumibles

Cada consumible se prorratea según su vida útil en días y se reparte entre los m² producidos en la jornada:

$$
\text{consumibleDia} = \sum_i \frac{\text{price\_usd}_i \times \text{cantidad}_i}{\text{vida\_util}_i}
$$

$$
\text{metrosDia} = \text{horasDia} \times \text{velocidadM2h}
\qquad
\text{costoConsumiblesM2} = \frac{\text{consumibleDia}}{\text{metrosDia}}
$$

`price_usd` y `vida_util` se toman de `consumibles[]` del perfil del equipo (`catalogo-pricelist.js`). Se aceptan también `pvp`/`price` y `vida_util_dias` como alias. `cantidad` es opcional (por defecto `1`). Los consumibles con `vida_util <= 0` se omiten; si `metrosDia = 0` o no hay consumibles, el costo es `0`.

---

### 4.8 Subtotal CVU

$$
\text{CVU} =
\text{costoTintaM2} +
\text{costoEnergiaM2} +
\text{costoSustratoM2} +
\text{costoSustratoDespM2} +
\text{costoConsumiblesM2} +
\frac{\text{cabezalMensual} + \text{desperdicioTintaMensual}}{\text{metrosMes}} +
\text{otroFactor}
$$

`otro_factor` está fijado en `0` por la UI y no se muestra como fila en la tabla.

---

## 5. Costos Fijos Unitarios (CFU)

Los cuatro conceptos son **mensuales**; se dividen entre `metros_mes` para obtener el costo por m².

### 5.1 Mano de obra

$$
\text{costoManoObraM2} = \frac{\text{costoMoMensual}}{\text{metrosMes}}
$$

### 5.2 Arrendamiento

$$
\text{costoArrendamientoM2} = \frac{\text{arrendamientoMensual}}{\text{metrosMes}}
$$

### 5.3 Depreciación

$$
\text{depreciacionMensual} = \frac{\text{valorEquipo}}{\text{mesesDepreciacion}}
\qquad
\text{costoDepreciacionM2} = \frac{\text{depreciacionMensual}}{\text{metrosMes}}
$$

`valorEquipo` es el `pvp_equipo` de la **variante seleccionada**; `mesesDepreciacion` es global (60 por defecto).

### 5.4 Servicio técnico (CoverPlus)

$$
\text{costoCoverPlusMensual} = \frac{\text{pvpCoverPlus}}{12}
\qquad
\text{costoServicioTecnicoM2} = \frac{\text{costoCoverPlusMensual}}{\text{metrosMes}}
$$

La fila **Servicio Técnico** de la tabla corresponde a este concepto.

### 5.5 Subtotal CFU

$$
\text{CFU} = \frac{\text{manoObra} + \text{arrendamiento} + \text{depreciación} + \text{coverPlus}}{\text{metrosMes}}
$$

---

## 6. Costo Total Unitario

$$
\boxed{\text{Costo Total Unitario} = \text{CVU} + \text{CFU}}
$$

Es el valor `tco_total_m2` que devuelve el motor y que se muestra en la última fila de la tabla. Los porcentajes de cada fila se calculan sobre este total:

$$
\%_i = \frac{\text{costo}_i}{\text{Costo Total Unitario}} \times 100
$$

---

## 7. Ejemplo numérico completo

**SureColor F570**, variante base, modo *7 Pasadas*, papel *DS Transfer 90gr*, `1.200 m²/mes`, jornada de `4 h/día`.

Datos:

| Dato | Valor |
| :--- | ---: |
| Tinta | 140 ml · `$17,67` → `0,126214 USD/ml` |
| Consumo | `5,00 ml/m²` |
| Papel | `$25` · `0,60 m × 30 m` → área `18 m²` |
| Energía | `0,20 kW` impresión · `0,03 kW` standby · `$0,23/kWh` |
| Cabezal | `$800` · 1 cabezal · 36 meses |
| Equipo | `$2.137` · 60 meses |
| Fijos | MO `$964,30` · arriendo `$0` · CoverPlus `$0` |
| Desperdicios | tinta `1 %` · sustrato `3 %` |

Resultados:

| Concepto | USD/m² | % |
| :--- | ---: | ---: |
| Tinta | 0,63 | 21,6 % |
| Sustrato | 1,39 | 47,6 % |
| Energía | 0,01 | 0,2 % |
| Desperdicio Sustrato | 0,04 | 1,4 % |
| Desperdicio Tinta | 0,00 | 0,0 % |
| Uso de Cabezal | 0,02 | 0,6 % |
| Consumibles | 0,00 | 0,0 % |
| **Subtotal (CVU)** | **2,09** | **71,5 %** |
| Mano de obra | 0,80 | 27,5 % |
| Arrendamiento | 0,00 | 0,0 % |
| Depreciación | 0,03 | 1,0 % |
| Servicio Técnico | 0,00 | 0,0 % |
| **Subtotal (CFU)** | **0,83** | **28,5 %** |
| **Costo Total Unitario** | **2,92** | **100,0 %** |

> Los porcentajes se redondean a 1 decimal; la suma de las filas puede diferir en 0,1 puntos por redondeo.

Comprobación de la fila Tinta:

$$
5{,}00 \times \frac{17{,}67}{140} = 5{,}00 \times 0{,}126214 = 0{,}6311 \approx 0{,}63
$$

---

## 8. Reglas, redondeo y casos borde

1. **Validaciones** (lanzan `ValidationError`):
   * `metros_mes <= 0` → “Metros/mes debe ser mayor a 0”.
   * `pct_desperdicio` fuera de `[0, 100)`.
   * `desperdicio_sustrato_pct` fuera de `[0, 100)`.
   * `volumen_tinta <= 0` (la UI fuerza `1` si no hay tintas para no bloquear el cálculo).
2. **Precisión:** el motor calcula sin redondear; la UI formatea a 2 decimales (`FormatoEs.fmtEs`) y los porcentajes a 1 decimal.
3. **Equipos DTG:** se reutilizan las mismas fórmulas y claves `*_m2`; solo cambian las etiquetas a `Und`, `Und/h` y `ml/Und`.
4. **Sin tintas configuradas:** `costoMlPonderado` devuelve `0`; la fila Tinta queda en `0` (no cae al fallback legacy porque la UI envía `precio_tinta_ml = 0`).
5. **Desperdicio de tinta:** usa la suma de capacidades de los envases, no el consumo real; es una regla heredada y deliberada.
6. **`horas_dia`:** define las horas de impresión y de reposo del cálculo de energía; si es `0` o la velocidad es `0`, la energía por m² es `0`.
7. **Moneda:** el cálculo es en USD. El toggle USD/COP aplica la TRM únicamente al mostrar los valores; no recalcula costos.
8. **`otro_factor`:** fijo en `0`; existe en la fórmula por compatibilidad, pero no tiene fila en la tabla.
9. **Consumibles:** el costo por m² usa los m²/día (`horas_dia × velocidad`); si no hay consumibles o la jornada/velocidad es `0`, la fila queda en `0`.

---

## 9. Trazabilidad en el código

| Concepto | Ubicación |
| :--- | :--- |
| Costo/ml ponderado | `simulador-tco/js/core/TintaService.js` → `costoMlPonderado()` |
| Selección del costo/ml y consumo | `simulador-tco/js/ui/SimuladorUI.js` → `collectParams()`, `getConsumoEfectivo()` |
| Fórmulas CVU/CFU/TCO | `simulador-tco/js/core/TCOCalculator.js` → `calcularTCO()` |
| Payback, VPN y TIR | `simulador-tco/js/core/PaybackService.js` → `calcularPayback()` |
| Construcción de `tintas`, `papeles`, `modos` | `simulador-tco/catalogo-pricelist.js` → `buildEquipoFromModel()` |
| Datos de entrada | `data.js` → `inks[]`, `variants[]`, `base_price_usd` |
| Formato numérico español | `simulador-tco/js/core/FormatoEs.js` → `fmtEs()`, `parseDecimalEs()` |
| Tabla de desglose | `simulador-tco/js/ui/SimuladorUI.js` → `renderResultados()` |

---

## 10. Glosario de variables

| Variable | Significado |
| :--- | :--- |
| `cvu_m2` | Costo variable unitario (USD/m²) |
| `costo_fijo_unitario` | Costo fijo unitario (USD/m²) |
| `tco_total_m2` | Costo total unitario (USD/m²) |
| `vpn` | Valor presente neto del flujo de caja (USD) |
| `tir_anual_pct` | Tasa interna de retorno anual efectiva (%) |
| `horizonte_meses` | Horizonte de evaluación (= meses de depreciación) |
| `detalle.tinta_m2` | Costo de tinta por m² |
| `detalle.energia_m2` | Costo de energía por m² |
| `detalle.sustrato_m2` | Costo del sustrato por m² |
| `detalle.sustrato_desperdicio_m2` | Costo del desperdicio de sustrato por m² |
| `detalle.desperdicio_tinta_m2` | Costo del desperdicio de tinta por m² |
| `detalle.cabezal_m2` | Costo de uso de cabezal por m² |
| `detalle.consumibles_m2` | Costo de consumibles por m² |
| `detalle.otro_factor_m2` | Factor adicional (siempre `0` en la UI) |

---

## 11. Análisis de rentabilidad: Payback, VPN y TIR

El simulador construye un flujo de caja mensual a partir del precio de venta implícito en el margen objetivo:

$$
\text{precioVentaM2} = \frac{\text{tco\_total\_m2}}{1 - \text{margen}}
$$

$$
CF = \text{precioVentaM2} \times Q - \text{cvu\_m2} \times Q - (\text{costosFijos} - \text{depreciación})
$$

Donde $Q$ es `metros_mes`. La depreciación se excluye porque no es una salida de caja; la inversión inicial se resta aparte.

**Horizonte:** $H = \lceil \text{meses\_depreciacion} \rceil$.

**Tasa mensual efectiva:**

$$
i = (1 + EA/100)^{1/12} - 1
$$

**VPN:**

$$
VPN = -I_0 + CF \times \frac{1-(1+i)^{-H}}{i}
$$

**TIR:** tasa mensual $i^*$ que hace $VPN=0$, resuelta por bisección. Se anualiza:

$$
TIR_{EA} = (1+i^*)^{12} - 1
$$

**Supuestos:**

- Flujo mensual constante.
- Antes de impuestos.
- Sin valor residual.
- Sin capital de trabajo ni escalamiento de precios/costos.
- El resultado depende del margen objetivo, del volumen, del horizonte y de la tasa de descuento.

**Casos borde:**

- Sin inversión o sin retorno: TIR no calculable (`—`).
- Tasa de descuento 0 %: se usa el caso límite $VPN = -I_0 + CF \times H$.
- TIR muy alta: la UI muestra `> 9.999 % EA`.
