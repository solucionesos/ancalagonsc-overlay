import React, { useMemo } from 'react';
import { Check, Flame, Minus, Plus, Trash2 } from 'lucide-react';
import type { AltarState } from '../types';

interface AltarPanelProps {
  altar: AltarState;
  onChangeAltar: (next: AltarState) => void;
  brotherName?: string | null;
}

export const AltarPanel: React.FC<AltarPanelProps> = ({
  altar,
  onChangeAltar,
  brotherName,
}) => {
  const aggregatedMaterials = useMemo(() => {
    const map = new Map<string, { label: string; required: number }>();
    for (const entry of altar.entries) {
      const qty = Math.max(1, entry.quantity || 1);
      for (const part of entry.parts || []) {
        const key = part.label.toLowerCase();
        const prev = map.get(key);
        const add = (Number(part.amount) || 1) * qty;
        if (prev) {
          prev.required += add;
        } else {
          map.set(key, { label: part.label, required: add });
        }
      }
    }
    return Array.from(map.entries()).map(([key, item]) => ({
      key,
      label: item.label,
      required: item.required,
      collected: altar.collected[key] || 0,
    }));
  }, [altar]);

  const totalRequired = aggregatedMaterials.reduce((s, m) => s + m.required, 0);
  const totalCollected = aggregatedMaterials.reduce(
    (s, m) => s + Math.min(m.collected, m.required),
    0,
  );
  const overallPct = totalRequired > 0 ? Math.round((totalCollected / totalRequired) * 100) : 0;

  const updateEntryQty = (id: string, delta: number) => {
    const nextEntries = altar.entries
      .map((e) => (e.id === id ? { ...e, quantity: e.quantity + delta } : e))
      .filter((e) => e.quantity > 0);
    onChangeAltar({ ...altar, entries: nextEntries });
  };

  const removeEntry = (id: string) => {
    onChangeAltar({
      ...altar,
      entries: altar.entries.filter((e) => e.id !== id),
    });
  };

  const setCollected = (key: string, val: number) => {
    const safe = Math.max(0, val);
    onChangeAltar({
      ...altar,
      collected: { ...altar.collected, [key]: safe },
    });
  };

  const clearAltar = () => {
    onChangeAltar({ entries: [], collected: {} });
  };

  return (
    <div className="dock-section">
      <div className="status-card">
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flame size={14} style={{ color: 'var(--gold)' }} />
            <strong>Altar de Forja</strong>
          </div>
          <span className="tabular-nums gold-text" style={{ fontSize: '0.8rem' }}>
            {overallPct}%
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${overallPct}%` }} />
        </div>
        <div className="row-between" style={{ marginTop: 4, fontSize: '0.72rem', color: 'var(--muted)' }}>
          <span>
            {brotherName
              ? `Sincronizado con ${brotherName}`
              : 'Guardado en SQLite local (conecta tu cuenta en Sistema para sincronizar)'}
          </span>
          {altar.entries.length > 0 && (
            <button type="button" className="link-btn" onClick={clearAltar}>
              Vaciar
            </button>
          )}
        </div>
      </div>

      {altar.entries.length === 0 ? (
        <div className="empty-state">
          Tu Altar de Forja está vacío. Busca cualquier <strong>Tecnomilagro (Plano)</strong> en la
          pestaña <strong>Códice</strong> y pulsa <em>+ Añadir al Altar</em>.
        </div>
      ) : (
        <>
          <div className="field-label">Planos en Forja ({altar.entries.length})</div>
          <div className="results-list">
            {altar.entries.map((entry) => (
              <div key={entry.id} className="result-card row-between">
                <div style={{ minWidth: 0 }}>
                  <div className="result-name">{entry.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                    {entry.parts.length} ofrendas por unidad
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => updateEntryQty(entry.id, -1)}
                    title="Restar 1"
                  >
                    <Minus size={12} />
                  </button>
                  <span className="tabular-nums" style={{ minWidth: 20, textAlign: 'center', fontWeight: 700 }}>
                    {entry.quantity}
                  </span>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => updateEntryQty(entry.id, 1)}
                    title="Sumar 1"
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => removeEntry(entry.id)}
                    title="Quitar del Altar"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="field-label" style={{ marginTop: 4 }}>
            Ofrendas Requeridas ({aggregatedMaterials.length})
          </div>
          <div className="results-list">
            {aggregatedMaterials.map((mat) => {
              const done = mat.collected >= mat.required;
              return (
                <div
                  key={mat.key}
                  className="result-card row-between"
                  style={{ borderColor: done ? 'rgba(16, 185, 129, 0.45)' : undefined }}
                >
                  <div>
                    <div
                      className="result-name"
                      style={{
                        color: done ? 'var(--ok)' : 'var(--text)',
                        textDecoration: done ? 'line-through' : 'none',
                      }}
                    >
                      {mat.label}
                    </div>
                    <div className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--gold)' }}>
                      {mat.collected} / {mat.required}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setCollected(mat.key, mat.collected - 1)}
                    >
                      <Minus size={12} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setCollected(mat.key, mat.collected + 1)}
                    >
                      <Plus size={12} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      title={done ? 'Reiniciar' : 'Marcar completo'}
                      onClick={() => setCollected(mat.key, done ? 0 : mat.required)}
                      style={{ color: done ? 'var(--ok)' : 'var(--gold)' }}
                    >
                      <Check size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
