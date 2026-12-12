import type { OriginInput, OriginKind, OriginRecord } from '../domain/Origin';

export interface OriginRepository {
  list(kind: OriginKind): Promise<OriginRecord[]>;
  save(kind: OriginKind, input: OriginInput, id?: string): Promise<{id: string}>;
  remove(kind: OriginKind, id: string): Promise<void>;
}
export class OriginService {
  constructor(private readonly repository: OriginRepository) {}
  list(kind: OriginKind): Promise<OriginRecord[]> { return this.repository.list(kind); }
  save(kind: OriginKind, input: OriginInput, id?: string): Promise<{id: string}> {
    if (!input.name.trim()) throw new Error('A name is required');
    return this.repository.save(kind,input,id);
  }
  remove(kind: OriginKind, id: string): Promise<void> { return this.repository.remove(kind,id); }
}
