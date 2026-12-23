// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useId, useState } from 'react';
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

/** Tocar no campo do telefone escreve logo «+244»: só o indicativo não é um número. */
const semSoIndicativo = (v) => String(v || '').trim().replace(/^\+?244$/, '');

/** O primeiro que falta na morada, com o campo a que pertence: { campo, mensagem }; null se está completa. */
export function faltaNaMorada(value) {
  if (!value.provinceName) return { campo: 'provincia', mensagem: 'Seleccione a província de entrega.' };
  if (!value.municipalityName) return { campo: 'municipio', mensagem: 'Seleccione o município de entrega.' };
  const locality = (value.localityName || value.localityCustom || '').trim();
  if (!locality) return { campo: 'localidade', mensagem: 'Indique o bairro, comuna ou localidade.' };
  if (!(value.street || '').trim()) return { campo: 'rua', mensagem: 'Indique a rua, avenida ou morada completa.' };
  if (!(value.reference || '').trim()) return { campo: 'referencia', mensagem: 'Indique um ponto de referência para a entrega.' };
  const phone = semSoIndicativo(value.phone);
  if (!phone) return { campo: 'telefone', mensagem: 'Indique o telefone de contacto para a entrega.' };
  if (!isValidAngolaPhone(phone)) return { campo: 'telefone', mensagem: 'Telefone inválido — use +244 9XX XXX XXX.' };
  return null;
}

/** O outro contacto é opcional; se vier, precisa de um telefone certo. */
export function faltaNoOutroContacto(value) {
  const relPhone = semSoIndicativo(value.relativePhone);
  if ((value.relativeName || '').trim() && !relPhone) return 'Indique o telefone deste contacto.';
  if (relPhone && !isValidAngolaPhone(relPhone)) return 'Telefone inválido — use +244 9XX XXX XXX.';
  return null;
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
    deliveryRelativePhone: semSoIndicativo(value.relativePhone) ? normalizeAngolaPhone(value.relativePhone) : '',
  };
}

/** Outra pessoa que possa receber ou indicar a morada: nome e telefone. */
export function OutroContacto({ value, onChange, erro = '' }) {
  const uid = useId();
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          aria-label="Nome do outro contacto"
          autoComplete="off"
          value={value.relativeName || ''}
          onChange={(e) => onChange({ ...value, relativeName: e.target.value })}
          placeholder="Nome"
        />
        <div>
          <Label htmlFor={`${uid}-tel`} className="sr-only">Telefone do outro contacto</Label>
          <PhoneInput
            id={`${uid}-tel`}
            value={value.relativePhone}
            onChange={(relativePhone) => onChange({ ...value, relativePhone })}
            autoComplete="off"
            placeholder="+244 9XX XXX XXX"
          />
        </div>
      </div>
      {erro
        ? <p className="text-xs font-medium text-destructive" role="alert">{erro}</p>
        : <p className="text-xs text-muted-foreground">Se não estiver em casa, ligamos a esta pessoa.</p>}
    </div>
  );
}

/** A morada de entrega. `erro` ({ campo, mensagem }, de `faltaNaMorada`) aparece por baixo do campo a que pertence. */
export default function AngolaAddressSelector({ value, onChange, disabled = false, erro = null }) {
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
  const fid = (name) => `${uid}-${name}`;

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

  const erroDe = (campo) => (erro?.campo === campo
    ? <p id={fid(`${campo}-erro`)} className="text-xs font-medium text-destructive" role="alert">{erro.mensagem}</p>
    : null);
  const invalido = (campo) => (erro?.campo === campo ? { 'aria-invalid': true, 'aria-describedby': fid(`${campo}-erro`) } : {});

  const showCustomLocality = localities.length === 0 || v.localityCustom || (!v.localityId && v.localityName === '');

  return (
    <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
      <div className="space-y-2" data-campo="provincia">
        <Label htmlFor={fid('provincia')}>Província *</Label>
        <Select value={v.provinceId || ''} onValueChange={onProvince} disabled={disabled || loadingProvinces}>
          <SelectTrigger id={fid('provincia')} {...invalido('provincia')}>
            <SelectValue placeholder={loadingProvinces ? 'A carregar...' : 'Seleccione a província'} />
          </SelectTrigger>
          <SelectContent>
            {provinces.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {erroDe('provincia')}
      </div>

      <div className="space-y-2" data-campo="municipio">
        <Label htmlFor={fid('municipio')}>Município *</Label>
        <Select
          value={v.municipalityId || ''}
          onValueChange={onMunicipality}
          disabled={disabled || !v.provinceId || loadingMunis}
        >
          <SelectTrigger id={fid('municipio')} {...invalido('municipio')}>
            <SelectValue placeholder={!v.provinceId ? 'Escolha a província primeiro' : loadingMunis ? 'A carregar...' : 'Seleccione o município'} />
          </SelectTrigger>
          <SelectContent>
            {municipalities.map((m) => (
              <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {erroDe('municipio')}
      </div>

      <div className="space-y-2 sm:col-span-2" data-campo="localidade">
        <Label htmlFor={localities.length > 0 ? fid('localidade') : fid('localidade-outra')}>Bairro / Comuna / Localidade *</Label>
        {localities.length > 0 && (
          <Select
            value={v.localityId || (v.localityCustom ? '__custom__' : '')}
            onValueChange={onLocality}
            disabled={disabled || !v.municipalityId || loadingLocs}
          >
            <SelectTrigger id={fid('localidade')}>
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
            {...invalido('localidade')}
          />
        )}
        {erroDe('localidade')}
      </div>

      <div className="space-y-2 sm:col-span-2" data-campo="rua">
        <Label htmlFor={fid('rua')}>Rua / Avenida / Morada *</Label>
        <Textarea
          id={fid('rua')}
          autoComplete="street-address"
          rows={2}
          value={v.street}
          onChange={(e) => set({ street: e.target.value })}
          placeholder="Rua, número, edifício, andar..."
          disabled={disabled}
          {...invalido('rua')}
        />
        {erroDe('rua')}
      </div>

      <div className="space-y-2 sm:col-span-2" data-campo="referencia">
        <Label htmlFor={fid('referencia')}>Ponto de referência *</Label>
        <Input
          id={fid('referencia')}
          autoComplete="off"
          value={v.reference}
          onChange={(e) => set({ reference: e.target.value })}
          placeholder="Ex.: junto ao mercado, casa azul..."
          disabled={disabled}
          {...invalido('referencia')}
        />
        {erroDe('referencia')}
      </div>

      <div className="space-y-2 sm:col-span-2" data-campo="telefone">
        <Label htmlFor={fid('telefone')}>Telefone de contacto *</Label>
        <PhoneInput
          id={fid('telefone')}
          value={v.phone}
          onChange={(phone) => set({ phone })}
          disabled={disabled}
        />
        {erroDe('telefone') || <p className="text-xs text-muted-foreground">Para lhe ligarmos no momento da entrega.</p>}
      </div>
    </div>
  );
}
