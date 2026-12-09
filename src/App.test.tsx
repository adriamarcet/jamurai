import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from './i18n';
import { App } from './App';
import { AppProviders } from './app/AppProviders';

function renderApp() {
  return render(
    <AppProviders>
      <App />
    </AppProviders>,
  );
}

describe('App shell', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('shows the logo and the untranslated slogan', () => {
    renderApp();
    expect(screen.getByText('Jamurai')).toBeInTheDocument();
    expect(screen.getByText('Cut long audio files into tracks')).toBeInTheDocument();
  });

  it('always shows the Ko-fi link and nothing else for donations', () => {
    renderApp();
    const links = screen.getAllByRole('link', { name: 'Apoya en Ko-fi' });
    expect(links.length).toBeGreaterThan(0);
    links.forEach((l) => expect(l).toHaveAttribute('href', 'https://ko-fi.com/jamurai'));
    expect(screen.queryByText(/bizum|paypal/i)).toBeNull();
  });

  it('switches every text to English, slogan stays the same', async () => {
    renderApp();
    await userEvent.setup().click(screen.getByText('Oscuro'));
    await i18n.changeLanguage('en');
    expect(await screen.findByText('Drop your rehearsal recording here')).toBeInTheDocument();
    expect(screen.getByText('Cut long audio files into tracks')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
