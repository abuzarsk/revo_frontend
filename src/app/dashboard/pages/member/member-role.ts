import { ENTITY_TYPE_IDS, getTokenFromLocalStorage, STORAGE_KEYS } from '../../../../constants';

export function readRoleId(): number | null {
  const stored = getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE);
  const fromToken = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.user?.default_role;
  const n = Number(stored ?? fromToken);
  return Number.isFinite(n) ? n : null;
}

export function workspaceLabel(): string {
  const role = readRoleId();
  if (role === ENTITY_TYPE_IDS.COMPANY) {
    return 'Brand Center';
  }
  if (role === ENTITY_TYPE_IDS.MEDIATOR) {
    return 'Partner Hub';
  }
  if (role === ENTITY_TYPE_IDS.USER) {
    return 'Member Portal';
  }
  return 'Enterprise Control';
}
