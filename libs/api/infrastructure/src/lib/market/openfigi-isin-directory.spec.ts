import { OpenFigiIsinDirectory } from './openfigi-isin-directory';

describe('OpenFigiIsinDirectory', () => {
  const directory = new OpenFigiIsinDirectory();
  const answer = (body: unknown, ok = true) =>
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok, status: ok ? 200 : 429, json: async () => body } as Response);
  afterEach(() => jest.restoreAllMocks());

  it('sends the ISIN and nothing else, and keeps the known markets in order of preference', async () => {
    const fetched = answer([{ data: [
      { name: 'FUND', ticker: 'AAA', exchCode: 'LN' }, { name: 'FUND', ticker: 'BBB', exchCode: 'FP' },
      { name: 'FUND', ticker: 'CCC', exchCode: 'US' }, { name: 'FUND', ticker: 'D E', exchCode: 'FP' },
    ] }]);

    expect(await directory.findByIsin('FR0000000001')).toEqual({
      name: 'FUND', listings: [{ ticker: 'BBB', market: 'paris' }, { ticker: 'AAA', market: 'london' }],
    });
    expect(fetched.mock.calls[0][1]?.body).toBe('[{"idType":"ID_ISIN","idValue":"FR0000000001"}]');
    expect(fetched.mock.calls[0][1]?.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('gives nothing for an unknown code or a refusal', async () => {
    answer([{ warning: 'No identifier found.' }]);
    expect(await directory.findByIsin('FR0000000001')).toBeNull();
    answer(null, false);
    expect(await directory.findByIsin('FR0000000001')).toBeNull();
  });
});
