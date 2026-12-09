import { useNavStore } from '../../store/useNavStore';
import { Header } from '../components/common';

const ISSUES_URL = 'https://github.com/Mogli-01/distrital-manager/issues';

export function AboutScreen() {
  const go = useNavStore((s) => s.go);
  return (
    <main className="screen">
      <Header title="Sobre" onBack={() => go('start')} />

      <div className="card prose">
        <p>
          <strong>Distrital Manager</strong> é um jogo de gestão de futebol sobre a pirâmide do futebol português, do
          distrital à Liga.
        </p>
        <p>
          É um <strong>projeto amador e gratuito</strong>, sem anúncios nem compras, e{' '}
          <strong>sem qualquer afiliação</strong> a clubes, ligas, associações de futebol ou à Federação Portuguesa de
          Futebol.
        </p>
        <p>
          Os nomes de clubes e jogadores são usados apenas para identificação. Os{' '}
          <strong>atributos dos jogadores são estimados pelo jogo</strong> a partir da divisão e da posição, e não
          representam a qualidade real de ninguém. Estádios, capacidades, cores, reputações e orçamentos marcados como
          estimados também o são.
        </p>
      </div>

      <div className="card prose">
        <p>
          <strong>Correções e remoções</strong>
        </p>
        <p>
          És jogador ou dirigente de um clube e queres corrigir ou remover um nome ou um emblema? Abre um pedido em:
        </p>
        <a className="btn wide" href={ISSUES_URL} target="_blank" rel="noreferrer">
          Pedir correção ou remoção
        </a>
        <p className="muted small">É preciso uma conta GitHub (gratuita) para abrir o pedido.</p>
      </div>
    </main>
  );
}
