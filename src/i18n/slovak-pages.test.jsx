import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { click, fakeCasino, flush } from '../test/casino.jsx';
import { LanguageProvider } from './LanguageContext.jsx';

vi.mock('../hooks/useServiceStatus.js', () => ({ useServiceStatus: () => ({ summary: null, error: null }) }));
vi.mock('../hooks/useMetrics.js', () => ({ useMetrics: () => ({ nodes: [], error: null }) }));
vi.mock('motion/react', async (importOriginal) => ({ ...(await importOriginal()), useReducedMotion: () => true }));

const { default: App } = await import('../App.jsx');
const { default: Casino } = await import('../pages/Casino.jsx');

const slovak = { getItem: () => 'sk', setItem() {} };
const renderSk = (ui, path = '/') =>
  render(
    <LanguageProvider storage={slovak} languages={['sk']}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </LanguageProvider>,
  );

afterEach(() => vi.useRealTimers());

describe('the whole site in Slovak', () => {
  test.each([
    ['/about', 'O Jozefovi Waldhauserovi'],
    ['/projects', 'Projekty'],
    ['/services', 'Odkazy/Služby'],
    ['/contact', 'Kontaktujte ma'],
    ['/nope', 'Jednotka nenájdená'],
  ])('%s has the Slovak heading "%s"', (path, heading) => {
    renderSk(<App />, path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Hlavné' })).toHaveTextContent('O mne');
  });

  test('the rack speaks Slovak', () => {
    renderSk(<App />, '/');
    expect(screen.getByRole('link', { name: 'Otvoriť O mne' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voľná skrutka' })).toBeInTheDocument();
    expect(screen.getByText('HLAVNÝ SERVER RACK')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zobraziť počasie' })).toBeInTheDocument();
  });

  test('About, Projects and Services content is Slovak', () => {
    const { unmount } = renderSk(<App />, '/about');
    expect(screen.getByRole('heading', { level: 2, name: 'Ako to začalo' })).toBeInTheDocument();
    expect(screen.getByText(/K serverom som sa dostal na SPŠ Snina/)).toBeInTheDocument();
    unmount();
    renderSk(<App />, '/projects');
    expect(screen.getByRole('heading', { name: 'Zamestnanie' })).toBeInTheDocument();
    expect(screen.getAllByText('Ťažká časť:')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'Zobraziť na GitHube →' })).toHaveLength(3); // the ERPNext card has no repo
  });

  test('the diagrams button on Services is Slovak', () => {
    renderSk(<App />, '/services');
    const button = screen.getByRole('button', { name: 'Zobraziť diagramy' });
    fireEvent.click(button);
    expect(button).toHaveAccessibleName('Skryť diagramy');
  });

  test('the ERPNext project card is Slovak', () => {
    renderSk(<App />, '/projects');
    const card = screen.getByRole('heading', { name: 'erp.waldhauser.sk' }).closest('article');
    expect(card).toHaveTextContent('Bakalárska práca, Unicorn University, 2026');
    expect(card).toHaveTextContent(/bežiaci na mojom vlastnom Kubernetes clustri/);
    expect(card).toHaveTextContent('NGINX úvodná stránka');
    expect(within(card).getByRole('link', { name: 'Otvoriť ERPNext →' })).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Prečítať prácu →' })).toBeInTheDocument();
  });

  test('the casino and JozefPay speak Slovak', async () => {
    vi.useFakeTimers();
    renderSk(<Casino api={fakeCasino({ signedIn: false }).api} gatewayRng={() => 0} />, '/casino');
    await flush();
    expect(screen.getByRole('region', { name: 'Najväčší frajeri' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lúzri' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Zadaj meno'), { target: { value: 'Ľudmila' } });
    await click(screen.getByRole('button', { name: 'Vstúpiť do kasína' }));
    fireEvent.change(screen.getByLabelText('Vytvor si PIN (4 číslice)'), { target: { value: '1234' } });
    await click(screen.getByRole('button', { name: 'Vstúpiť do kasína' }));
    expect(screen.getByRole('button', { name: 'Odhlásiť sa' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Kasíno' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Točiť' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Výplaty' })).toHaveTextContent('SKRUTKA');
    await click(screen.getByRole('button', { name: 'Ruleta' }));
    expect(screen.getByLabelText('Stávka na')).toHaveTextContent('Červená');
    expect(screen.getByRole('button', { name: 'Vzdať sa' })).toBeInTheDocument();
    await click(screen.getByRole('button', { name: 'Blackjack' }));
    expect(screen.getByRole('button', { name: 'Rozdať' })).toBeInTheDocument();

    await click(screen.getByRole('button', { name: 'Pridať prostriedky' }));
    const dialog = screen.getByRole('dialog', { name: /JozefPay/ });
    expect(within(dialog).getByRole('status')).toHaveTextContent('Pripájanie k JozefPay…');
    act(() => vi.advanceTimersByTime(5000));
    await flush();
    expect(within(dialog).getByText('10 000,00 €')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Suma'), { target: { value: '200000' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Nedostatočný zostatok');
    expect(dialog).toHaveTextContent(/fiktívna platobná služba/);

    await click(within(dialog).getByRole('button', { name: 'Došli mi peniaze' }));
    expect(within(dialog).getByRole('heading', { name: 'Krvavá zmluva' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      'Týmto podpisom a 30x kliknutím na tlačidlo predávam vlastníctvo všetkého svojho majetku a duševného vlastníctva Jozefovi Waldhauserovi.',
    );
    await click(within(dialog).getByRole('button', { name: 'Podpísať' }));
    const tap = within(dialog).getByRole('button', { name: '30x KLIK!' });
    for (let i = 0; i < 26; i += 1) fireEvent.click(tap);
    expect(tap).toHaveTextContent('OH ÁNO...');
    for (let i = 0; i < 4; i += 1) fireEvent.click(tap);
    await flush();
    act(() => vi.advanceTimersByTime(1000));
    await flush();
    expect(dialog).toHaveTextContent(/3\s000,00\s€ bolo pridaných na Váš účet\./);
  });
});
