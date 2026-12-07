(function (global) {
  'use strict';

  function num(v, def) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (def || 0);
  }

  function annuityFactor(rate, periods) {
    const n = Math.max(0, Math.floor(periods));
    if (n <= 0) return 0;
    if (Math.abs(rate) < 1e-12) return n;
    return (1 - Math.pow(1 + rate, -n)) / rate;
  }

  function npvAt(rate, inversion, flujo, periods) {
    const n = Math.max(0, Math.floor(periods));
    if (n <= 0) return -inversion;
    if (Math.abs(rate) < 1e-12) return -inversion + flujo * n;
    return -inversion + flujo * (1 - Math.pow(1 + rate, -n)) / rate;
  }

  function calcularTIR(inversion, flujo, periods) {
    const n = Math.max(0, Math.floor(periods));
    if (!(inversion > 0)) return { valor: null, estado: 'Sin inversión' };
    if (!(flujo > 0)) return { valor: null, estado: 'Sin retorno' };
    if (n <= 0) return { valor: null, estado: 'Horizonte inválido' };

    const npv0 = -inversion + flujo * n;
    if (Math.abs(npv0) < 1e-9) return { valor: 0, estado: 'ok' };

    let lo;
    let hi;
    if (npv0 > 0) {
      lo = 0;
      hi = 1;
      let guard = 0;
      while (npvAt(hi, inversion, flujo, n) > 0 && guard < 80) {
        hi *= 2;
        guard++;
      }
      if (npvAt(hi, inversion, flujo, n) > 0) return { valor: null, estado: 'No calculable' };
    } else {
      lo = -0.999999;
      hi = 0;
      if (npvAt(lo, inversion, flujo, n) <= 0) return { valor: null, estado: 'No calculable' };
    }

    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      const valor = npvAt(mid, inversion, flujo, n);
      if (Math.abs(valor) < 1e-9) return { valor: mid, estado: 'ok' };
      if (valor > 0) lo = mid;
      else hi = mid;
      if (Math.abs(hi - lo) < 1e-12) break;
    }
    return { valor: (lo + hi) / 2, estado: 'ok' };
  }

  function calcularPayback(input) {
    const p = input || {};
    const inversion = num(p.inversion);
    const tco = num(p.tco_total_m2);
    const cvu = num(p.cvu_m2);
    const metrosMes = num(p.metros_mes);
    const costosFijosMensual = num(p.costos_fijos_mensual);
    const depreciacionMensual = num(p.depreciacion_mensual);
    const margenPct = num(p.margen_pct);
    const tasaAnualPct = num(p.tasa_anual_pct);
    const horizonte = Math.max(1, Math.ceil(num(p.meses_depreciacion, 60)));

    const margen = margenPct / 100;
    let precioVentaM2 = 0;
    if (margen < 1) {
      precioVentaM2 = tco / (1 - margen);
    }
    const ingresoMensual = precioVentaM2 * metrosMes;
    // Payback de caja: la depreciación no es una salida de caja mensual.
    // Se excluye del margen para no restar la inversión dos veces (inversión inicial + depreciación).
    const costosFijosCaja = Math.max(0, costosFijosMensual - depreciacionMensual);
    const margenMensual = ingresoMensual - (cvu * metrosMes) - costosFijosCaja;

    // Tasa mensual efectiva: la entrada está expresada como %EA.
    const tasaAnual = tasaAnualPct / 100;
    const r = tasaAnual > -1 ? Math.pow(1 + tasaAnual, 1 / 12) - 1 : 0;

    const vpn = -inversion + margenMensual * annuityFactor(r, horizonte);
    const tir = calcularTIR(inversion, margenMensual, horizonte);
    let tirAnualPct = null;
    if (tir.valor != null) {
      const anual = Math.pow(1 + tir.valor, 12) - 1;
      if (Number.isFinite(anual)) tirAnualPct = anual * 100;
    }

    const resultado = {
      inversion_inicial: inversion,
      precio_venta_m2: precioVentaM2,
      ingreso_mensual: ingresoMensual,
      margen_mensual: margenMensual,
      costos_fijos_caja: costosFijosCaja,
      depreciacion_mensual: depreciacionMensual,
      volumen_mensual: metrosMes,
      horizonte_meses: horizonte,
      tasa_mensual: r,
      vpn: vpn,
      tir_mensual: tir.valor,
      tir_anual_pct: tirAnualPct,
      tir_estado: tir.estado,
      payback_simple: null,
      payback_descontado: null,
      payback_simple_estado: null,
      payback_descontado_estado: null,
      serie: { meses: [], simple: [], descontado: [] }
    };

    // Serie
    let acumSimple = -inversion;
    let acumDesc = -inversion;
    for (let n = 0; n <= horizonte; n++) {
      resultado.serie.meses.push(n);
      if (n === 0) {
        resultado.serie.simple.push(acumSimple);
        resultado.serie.descontado.push(acumDesc);
      } else {
        acumSimple += margenMensual;
        acumDesc += margenMensual / Math.pow(1 + r, n);
        resultado.serie.simple.push(acumSimple);
        resultado.serie.descontado.push(acumDesc);
      }
    }

    function calc(tipo) {
      if (inversion <= 0) return { valor: 0.0, estado: 'Sin inversión' };
      if (margenMensual <= 0) return { valor: null, estado: 'Sin retorno' };

      let acumPrev = -inversion;
      for (let n = 1; n <= horizonte; n++) {
        const flujo = tipo === 'simple' ? margenMensual : (margenMensual / Math.pow(1 + r, n));
        const acum = acumPrev + flujo;
        if (acum >= 0) {
          const meses = (n - 1) + ((-acumPrev) / flujo);
          return { valor: meses, estado: 'ok' };
        }
        acumPrev = acum;
      }
      return { valor: null, estado: 'Mayor a ' + horizonte + ' meses' };
    }

    const simple = calc('simple');
    const desc = calc('descontado');
    resultado.payback_simple = simple.valor;
    resultado.payback_simple_estado = simple.estado;
    resultado.payback_descontado = desc.valor;
    resultado.payback_descontado_estado = desc.estado;

    return resultado;
  }

  global.CTTCO = global.CTTCO || {};
  global.CTTCO.PaybackService = { calcularPayback };
})(window);
