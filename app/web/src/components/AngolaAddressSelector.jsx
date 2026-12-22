// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useId, useState } from 'react';
import { ChevronDown, Loader2, MapPin, Phone, Users } from '@/icones';
import { getGeoMunicipalities, getGeoProvinces, getGeoLocalities } from '@/api/PlatformApi';
import geoFallback from '@/data/angola-geo-2024.json';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import PhoneInput from '@/components/PhoneInput';
import { isValidAngolaPhone, normalizeAngolaPhone } from '@/lib/angolaPhone';

const emptyAddress = {
  provinceId: '',
  provinceName: '',
  municipalityId: '',
  municipalityName: '',
  localityId: '',
  localityName: '',
  localityCustom: '',
  street: '',
  reference: '',
  phone: '',
  relativeName: '',
  relativePhone: '',
};

function useGeoList(loader, deps = []) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loader();
      setItems(data || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { load(); }, [load]);

  return { items, loading, reload: load };
}

function fallbackProvinces() {
  return (geoFallback.provinces || []).map((p) => ({
    id: p.slug,
    name: p.name,
    slug: p.slug,
    capital: p.capital,
    sort_order: p.sort_order,
  }));
}

function fallbackMunicipalities(provinceSlug) {
  const prov = (geoFallback.provinces || []).find((p) => p.slug === provinceSlug || p.name === provinceSlug);
  if (!prov) return [];
  return (prov.municipalities || []).map((m) => ({
    id: `${prov.slug}-${m.slug}`,
    name: m.name,
    slug: m.slug,
    sort_order: m.sort_order,
  }));
}

function fallbackLocalities(provinceSlug, municipalitySlug) {
  const prov = (geoFallback.provinces || []).find((p) => p.slug === provinceSlug);
  const muni = prov?.municipalities?.find((m) => m.slug === municipalitySlug || m.name === municipalitySlug);
  return (muni?.localities || []).map((l, i) => ({
    id: `${muni.slug}-${i}`,
    name: l.name,
    type: l.type || 'bairro',
    sort_order: l.sort_order,
  }));
}

/** O telefone escrito, ou '' se só lá está o indicativo que o campo põe sozinho. */
const telefoneEscrito = (v) => (String(v || '').replace(/\D/g, '').replace(/^244/, '') ? String(v).trim() : '');

/** Os campos da morada, pela ordem em que aparecem: é por ela que se leva a pessoa ao primeiro que falta. */
export const CAMPOS_DA_MORADA = ['provincia', 'municipio', 'localidade', 'rua', 'referencia', 'telefone', 'telefone-parente'];

/** O que falta na morada, campo a campo (`{ municipio: 'Seleccione…' }`), para se dizer junto de cada um. */
export function errosDaMorada(value) {
  const e = {};
  if (!value.provinceName) e.provincia = 'Seleccione a província de entrega.';
  else if (!value.municipalityName) e.municipio = 'Seleccione o município de entrega.';
  // Sem município não se consegue escolher o bairro: um erro de cada vez, para não se dizer duas vezes a mesma falta.
  else if (!(value.localityName || value.localityCustom || '').trim()) e.localidade = 'Indique o bairro, comuna ou localidade.';
  if (!(value.street || '').trim()) e.rua = 'Indique a rua, avenida ou morada completa.';
  if (!(value.reference || '').trim()) e.referencia = 'Indique um ponto de referência para a entrega.';
  const phone = telefoneEscrito(value.phone);
  if (!phone) e.telefone = 'Indique o telefone de contacto para a entrega.';
  else if (!isValidAngolaPhone(phone)) e.telefone = 'Telefone inválido: use +244 9XX XXX XXX.';
  const relPhone = telefoneEscrito(value.relativePhone);
  if ((value.relativeName || '').trim() && !relPhone) e['telefone-parente'] = 'Indique o telefone do parente ou contacto próximo.';
  else if (relPhone && !isValidAngolaPhone(relPhone)) e['telefone-parente'] = 'Telefone do contacto próximo inválido.';
  return e;
}

const DO_CAMPO = {
  provincia: ['provinceName'], municipio: ['municipalityName'], localidade: ['localityName', 'localityCustom'], rua: ['street'],
  referencia: ['reference'], telefone: ['phone'], 'telefone-parente': ['relativeName', 'relativePhone'],
};
/** Os avisos que ainda valem depois de a pessoa mexer na morada: sai o do campo em que mexeu, ficam os outros. */
export function errosQueFicam(erros, antes, depois) {
  const ficam = Object.entries(erros || {}).filter(([campo]) => (DO_CAMPO[campo] || []).every((k) => (antes?.[k] || '') === (depois?.[k] || '')));
  return ficam.length ? Object.fromEntries(ficam) : undefined;
}

export function validateAngolaAddress(value, { requireDelivery = true } = {}) {
  if (!requireDelivery) return null;
  const e = errosDaMorada(value);
  const primeiro = CAMPOS_DA_MORADA.find((c) => e[c]);
  return primeiro ? e[primeiro] : null;
}

export function angolaAddressToPayload(value) {
  const locality = (value.localityName || value.localityCustom || '').trim();
  const parts = [value.street, locality, value.municipalityName, value.provinceName].filter(Boolean);
  const full = parts.join(', ') + (value.reference ? ` — Ref: ${value.reference}` : '') + ', Angola';
  return {
    deliveryProvinceId: value.provinceId,
    deliveryProvince: value.provinceName,
    deliveryMunicipalityId: value.municipalityId,
    deliveryMunicipality: value.municipalityName,
    deliveryLocalityId: value.localityId,
    deliveryLocality: locality,
    deliveryStreet: (value.street || '').trim(),
    deliveryReference: (value.reference || '').trim(),
    deliveryAddressFull: full,
    address: full,
    city: value.municipalityName || value.provinceName,
    phone: normalizeAngolaPhone(value.phone || ''),
    deliveryRelativeName: (value.relativeName || '').trim(),
    deliveryRelativePhone: telefoneEscrito(value.relativePhone) ? normalizeAngolaPhone(value.relativePhone) : '',
  };
}

/**
 * A morada de entrega. `erros` é o que falta, campo a campo (`errosDaMorada`); `idBase` dá um identificador conhecido a
 * cada campo (`<idBase>-rua`…), para quem o usa levar a pessoa ao primeiro que falta.
 */
export default function AngolaAddressSelector({ value, onChange, disabled = false, erros = {}, idBase = '' }) {
  const v = { ...emptyAddress, ...value };

  const { items: provinces, loading: loadingProvinces } = useGeoList(async () => {
    const list = await getGeoProvinces();
    return list.length ? list : fallbackProvinces();
  });

  const { items: municipalities, loading: loadingMunis } = useGeoList(async () => {
    if (!v.provinceId) return [];
    try {
      const list = await getGeoMunicipalities(v.provinceId);
      if (list.length) return list;
    } catch {}
    const prov = provinces.find((p) => p.id === v.provinceId);
    return fallbackMunicipalities(prov?.slug || v.provinceId);
  }, [v.provinceId, provinces]);

  const { items: localities, loading: loadingLocs } = useGeoList(async () => {
    if (!v.municipalityId) return [];
    try {
      const list = await getGeoLocalities(v.municipalityId);
      if (list.length) return list;
    } catch {}
    const prov = provinces.find((p) => p.id === v.provinceId);
    const muni = municipalities.find((m) => m.id === v.municipalityId);
    return fallbackLocalities(prov?.slug, muni?.slug || muni?.name);
  }, [v.municipalityId, v.provinceId, provinces, municipalities]);

  const set = (patch) => onChange({ ...v, ...patch });
  // Rótulos ligados aos campos (leitores de ecrã, e tocar no rótulo foca o campo).
  const uid = useId();
  const fid = (name) => `${idBase || uid}-${name}`;
  const comErro = (campo) => (erros[campo] ? { 'aria-invalid': true, 'aria-describedby': `${fid(campo)}-erro` } : {});
  const erro = (campo) => erros[campo] && <p id={`${fid(campo)}-erro`} className="text-xs font-medium text-destructive" role="alert">{erros[campo]}</p>;
  // O contacto de um parente é opcional: fica recolhido até ser preciso, para a morada caber no telemóvel.
  const [comParente, setComParente] = useState(false);
  const mostraParente = comParente || !!(v.relativeName || telefoneEscrito(v.relativePhone)) || !!erros['telefone-parente'];

  const onProvince = (id) => {
    const p = provinces.find((x) => x.id === id);
    set({
      provinceId: id,
      provinceName: p?.name || '',
      municipalityId: '',
      municipalityName: '',
      localityId: '',
      localityName: '',
      localityCustom: '',
    });
  };

  const onMunicipality = (id) => {
    const m = municipalities.find((x) => x.id === id);
    set({
      municipalityId: id,
      municipalityName: m?.name || '',
      localityId: '',
      localityName: '',
      localityCustom: '',
    });
  };

  const onLocality = (id) => {
    if (id === '__custom__') {
      set({ localityId: '', localityName: '', localityCustom: v.localityCustom });
      return;
    }
    const l = localities.find((x) => x.id === id);
    set({ localityId: id, localityName: l?.name || '', localityCustom: '' });
  };

  const showCustomLocality = localities.length === 0 || v.localityCustom || (!v.localityId && v.localityName === '');

  return (
    <div className="space-y-3 rounded-lg border border-marca/20 bg-marca/5 p-3">
      <div className="flex items-center gap-2 text-sm font-medium text-primary">
        <MapPin className="h-4 w-4" />
        Local de entrega em Angola
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={fid('provincia')}>Província *</Label>
          <Select value={v.provinceId || ''} onValueChange={onProvince} disabled={disabled || loadingProvinces}>
            <SelectTrigger id={fid('provincia')} {...comErro('provincia')}>
              <SelectValue placeholder={loadingProvinces ? 'A carregar...' : 'Seleccione a província'} />
            </SelectTrigger>
            <SelectContent>
              {provinces.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {erro('provincia')}
        </div>

        <div className="space-y-2">
          <Label htmlFor={fid('municipio')}>Município *</Label>
          <Select
            value={v.municipalityId || ''}
            onValueChange={onMunicipality}
            disabled={disabled || !v.provinceId || loadingMunis}
          >
            <SelectTrigger id={fid('municipio')} {...comErro('municipio')}>
              <SelectValue placeholder={!v.provinceId ? 'Escolha a província primeiro' : loadingMunis ? 'A carregar...' : 'Seleccione o município'} />
            </SelectTrigger>
            <SelectContent>
              {municipalities.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {erro('municipio')}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={localities.length > 0 ? fid('localidade') : fid('localidade-outra')}>Bairro / Comuna / Localidade *</Label>
          {localities.length > 0 && (
            <Select
              value={v.localityId || (v.localityCustom ? '__custom__' : '')}
              onValueChange={onLocality}
              disabled={disabled || !v.municipalityId || loadingLocs}
            >
              <SelectTrigger id={fid('localidade')} {...comErro('localidade')}>
                <SelectValue placeholder={loadingLocs ? 'A carregar...' : 'Seleccione ou escreva abaixo'} />
              </SelectTrigger>
              <SelectContent>
                {localities.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                    {l.type ? <span className="text-muted-foreground text-xs ml-1">({l.type})</span> : null}
                  </SelectItem>
                ))}
                <SelectItem value="__custom__">Outra localidade (especificar)</SelectItem>
              </SelectContent>
            </Select>
          )}
          {(showCustomLocality || localities.length === 0) && (
            <Input
              id={fid('localidade-outra')}
              aria-label="Bairro, comuna ou localidade"
              autoComplete="address-level3"
              value={v.localityCustom || v.localityName}
              onChange={(e) => set({ localityCustom: e.target.value, localityName: '', localityId: '' })}
              placeholder="Ex.: Bairro Operário, Comuna X, aldeia..."
              disabled={disabled || !v.municipalityId}
              {...comErro('localidade')}
            />
          )}
          {erro('localidade')}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={fid('rua')}>Rua / Avenida / Morada *</Label>
          <Textarea
            id={fid('rua')}
            autoComplete="street-address"
            rows={2}
            value={v.street}
            onChange={(e) => set({ street: e.target.value })}
            placeholder="Rua, número, edifício, andar..."
            disabled={disabled}
            {...comErro('rua')}
          />
          {erro('rua')}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={fid('referencia')}>Ponto de referência *</Label>
          <Input
            id={fid('referencia')}
            autoComplete="off"
            value={v.reference}
            onChange={(e) => set({ reference: e.target.value })}
            placeholder="Ex.: junto ao mercado, à escola…"
            disabled={disabled}
            {...comErro('referencia')}
          />
          {erro('referencia') || <p className="text-xs text-muted-foreground">Ajuda quem entrega a encontrar a casa.</p>}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={fid('telefone')} className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-primary" />
            Telefone de contacto *
          </Label>
          <PhoneInput
            id={fid('telefone')}
            value={v.phone}
            onChange={(phone) => set({ phone })}
            disabled={disabled}
            {...comErro('telefone')}
          />
          {erro('telefone') || <p className="text-xs text-muted-foreground">Para lhe ligarem no momento da entrega.</p>}
        </div>

        {!mostraParente ? (
          <button
            type="button"
            className="flex min-h-11 items-center gap-1.5 text-left text-sm font-medium text-primary sm:col-span-2"
            onClick={() => setComParente(true)}
            disabled={disabled}
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            Juntar um parente ou vizinho que possa receber
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        ) : (
        <div className="space-y-2 sm:col-span-2 rounded-lg border border-dashed border-muted-foreground/20 p-3 bg-background/50">
          <Label className="flex items-center gap-1.5 text-muted-foreground">
            <Users className="h-3.5 w-3.5" />
            Parente ou contacto próximo (opcional)
          </Label>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              aria-label="Nome do parente ou contacto próximo"
              autoComplete="off"
              value={v.relativeName}
              onChange={(e) => set({ relativeName: e.target.value })}
              placeholder="Nome do familiar"
              disabled={disabled}
            />
            <Label htmlFor={fid('telefone-parente')} className="sr-only">Telefone do parente</Label>
            <PhoneInput
              id={fid('telefone-parente')}
              value={v.relativePhone}
              onChange={(relativePhone) => set({ relativePhone })}
              disabled={disabled}
              autoComplete="off"
              {...comErro('telefone-parente')}
            />
          </div>
          {erro('telefone-parente') || (
            <p className="text-xs text-muted-foreground">Alguém que possa receber ou indicar a morada, se não estiver no local.</p>
          )}
        </div>
        )}
      </div>

      {(loadingProvinces || loadingMunis) && (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> A sincronizar mapa administrativo...
        </p>
      )}
    </div>
  );
}
