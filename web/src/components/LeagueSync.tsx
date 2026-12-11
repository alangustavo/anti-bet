// Mantém o perfil do jogador no servidor da liga: nome do time e escalação (para quem fechar a liga
// simular a temporada com o time de cada um). Sem interface: só efeitos.
import { useEffect, useRef } from 'react';
import { useGame } from '../lib/store';
import { useProfile } from '../lib/profile';
import { leagueState, saveProfile } from '../lib/league';
import { setClubName, USER_CLUB } from '../lib/squad';

export function LeagueSync() {
  const { lineup } = useGame();
  const p = useProfile();
  const sent = useRef<string>('');

  // O próprio time aparece com o nome escolhido em toda a interface.
  useEffect(() => {
    setClubName(USER_CLUB, p.role === 'player' ? p.team : null);
  }, [p.team, p.role]);

  // Outro aparelho: traz o nome do time salvo no servidor.
  useEffect(() => {
    if (!p.address || !p.signedIn || p.team) return;
    let alive = true;
    leagueState(p.address)
      .then((s) => alive && s.profile?.team && p.setTeam(s.profile.team))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [p.address, p.signedIn, p.team, p]);

  // Escalação nova: envia (com atraso, para não mandar a cada ajuste de peso).
  useEffect(() => {
    if (!p.auth || !p.team || p.role !== 'player' || !lineup) return;
    const body = JSON.stringify([p.team, lineup]);
    if (body === sent.current) return;
    const id = setTimeout(() => {
      saveProfile(p.auth!, p.team!, lineup)
        .then(() => (sent.current = body))
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(id);
  }, [lineup, p.auth, p.team, p.role]);

  return null;
}
