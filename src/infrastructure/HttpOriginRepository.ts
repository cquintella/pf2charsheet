import type { OriginRepository } from '../application/OriginService';
import type { OriginInput, OriginKind, OriginRecord } from '../domain/Origin';

export class HttpOriginRepository implements OriginRepository {
  async list(kind: OriginKind): Promise<OriginRecord[]> {
    const response: Response = await fetch(`/api/origins/${kind}`);
    if (!response.ok) throw new Error('Failed to load origins');
    return response.json() as Promise<OriginRecord[]>;
  }
  async save(kind: OriginKind, input: OriginInput, id?: string): Promise<{id: string}> {
    const response: Response = await fetch(`/api/origins/${kind}${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error('Failed to save origin');
    return response.json() as Promise<{id: string}>;
  }
  async remove(kind: OriginKind, id: string): Promise<void> {
    const response: Response = await fetch(`/api/origins/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Failed to remove origin');
  }
}
