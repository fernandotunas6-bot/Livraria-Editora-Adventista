import { betterFix } from '@/lib/deliveryTracking';

/**
 * A leitura mais precisa do GPS que o telemóvel der num tempo curto (a regra do checkout, agora para todos): ouve o GPS
 * até chegar a `ate` metros (±20 m) ou até passarem `maxMs` (15 s), e fica com a melhor. A primeira leitura de um
 * telemóvel é muitas vezes pela rede, com centenas de metros de erro; esperar uns segundos dá a do GPS.
 *
 * Devolve `{ lat, lng, accuracy }`. Sem nenhuma leitura, rejeita com o erro do navegador (o `code` diz se foi recusada,
 * se não há sinal ou se acabou o tempo).
 */
export function melhorLeitura({ ate = 20, maxMs = 15000, geolocation = globalThis.navigator?.geolocation } = {}) {
  return new Promise((resolve, reject) => {
    if (!geolocation?.watchPosition) {
      reject(Object.assign(new Error('Este aparelho não dá a localização.'), { code: 0 }));
      return;
    }
    let melhor = null;
    let vigia = null;
    let acabou = false;
    const fim = (erro) => {
      if (acabou) return;
      acabou = true;
      clearTimeout(relogio);
      if (vigia !== null) geolocation.clearWatch(vigia);
      if (melhor) resolve(melhor);
      else reject(erro || Object.assign(new Error('O GPS não respondeu a tempo.'), { code: 3 }));
    };
    const relogio = setTimeout(() => fim(), maxMs);
    vigia = geolocation.watchPosition(
      ({ coords }) => {
        melhor = betterFix(melhor, { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
        if (Number.isFinite(melhor.accuracy) && melhor.accuracy <= ate) fim();
      },
      (erro) => {
        // recusada: não vale a pena esperar; sem sinal, espera-se pelo resto do tempo (pode chegar uma leitura)
        if (erro?.code === 1) fim(erro);
      },
      { enableHighAccuracy: true, timeout: maxMs, maximumAge: 0 },
    );
    if (acabou && vigia !== null) geolocation.clearWatch(vigia);
  });
}

/**
 * A autorização da localização já dada? Sem a pergunta ao navegador (`permissions` não existe nalguns), conta como não:
 * assim nunca se pede a localização sem a pessoa carregar num botão.
 */
export async function localizacaoAutorizada(permissions = globalThis.navigator?.permissions) {
  try {
    const r = await permissions?.query?.({ name: 'geolocation' });
    return r?.state === 'granted';
  } catch {
    return false;
  }
}
