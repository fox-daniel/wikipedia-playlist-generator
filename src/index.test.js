import { env, createExecutionContext, waitOnExecutionContext, SELF } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from './index.js';
import { extractLinks, getLinks, callAPI } from './index.js';

const TEST_JSON = JSON.parse(`{
  "batchcomplete": "",
  "query": {
    "pages": {
      "562925": {
        "pageid": 562925,
        "ns": 0,
        "title": "I Am Sitting in a Room",
        "links": [
          {
            "ns": 0,
            "title": "Alvin Lucier"
          },
          {
            "ns": 0,
            "title": "Amar Bose"
          },
          {
            "ns": 0,
            "title": "Brandeis University"
          },
          {
            "ns": 0,
            "title": "Compression artifact"
          },
          {
            "ns": 0,
            "title": "Stuttering"
          }
        ]
      }
    }
  },
  "limits": {
    "links": 500
  }
}`);

const TEST_TITLE = 'I Am Sitting in a Room';

describe('BFSScraper tests', () => {
	it('extracts links from json', async () => {
		const ctx = createExecutionContext();

		const links = await extractLinks(TEST_JSON);
		await waitOnExecutionContext(ctx);

		expect(links).contains('Alvin Lucier');
		expect(links.length).toBe(5);
	});

	it('get links from a title', async () => {
		const ctx = createExecutionContext();

		const links = await getLinks(TEST_TITLE);
		await waitOnExecutionContext(ctx);

		expect(links).contains('Alvin Lucier');
	});
});
