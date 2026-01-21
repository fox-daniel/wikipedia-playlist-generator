/**
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker

 * - use keywords to filter
 * - look for song pages
 * - look for artists, and explore their links
 * distinction between page to explore and page to use title for a song API query

 */

const LINK_LIMIT = 50;
// Wikipedia etiquette requests 1 second rate limit on API requests.
const REQUEST_THROTTLE_MS = 1000;
const HEADERS = new Headers({
	'User-Agent': 'WikipediaPlaylistGenerator/0.2 (https://github.com/fox-daniel/wikipedia-playlist-generator)',
	'API-User-Agent': 'WikipediaplaylistGenerator/0.2 (https://github.com/fox-daniel/wikipedia-playlist-generator)',
});
const STARTING_TITLE = 'I Can See Clearly Now';

export default {
	async fetch(request, env, ctx) {
		await clearKV(env);
		const startTitle = STARTING_TITLE;
		const queue = [];
		let count = 0;
		queue.push(startTitle);
		while (queue.length > 0 && count < LINK_LIMIT) {
			const title = queue.shift();
			console.log(`count: ${count}`);
			console.log(`queue length: ${queue.length}`);

			const val = await env.VISITED_TITLES.get(title);
			if (val) {
				continue;
			}

			const categories = await getCategories(title);

			// Three cases
			// 1) Neither song nor album: don't continue processing
			// 2) If song: add to playlist, also continue processing
			// 3) If album: continue processing

			let titleIsSong = await isSong(categories);
			let titleIsAlbum = await isAlbum(categories);
			// if (titleIsSong) {
			// 	addTitleToPlaylist(title, categories);
			// }

			if (!(titleIsSong || titleIsAlbum)) {
				continue;
			}

			console.log(JSON.stringify(categories));

			const titles = await getLinks(title);

			try {
				await env.VISITED_TITLES.put(title, '1'); // Mark as VISITED
				count += 1;
			} catch (error) {
				console.error(`failed to add ${title} to VISITED_TITLES: ${error}`);
			}

			processTitles(titles, queue, env); // For new links, if in VISITED don't add to queue again
			await delay(REQUEST_THROTTLE_MS);
		}
		const list = await env.VISITED_TITLES.list();
		const titles = list.keys.map((key) => key.name);
		console.log(`number of titles visited: ${titles.length}`);
		console.log(`number of titles in queue: ${queue.length}`);
		return new Response(`Visited ${titles.length} titles.`, { headers: { 'Content-Type': 'text/plain' } });
	},
};

export async function callAPI(title) {
	let apiURL = `https://en.wikipedia.org/w/api.php?\
		action=query&\
		prop=links&\
		pllimit=max&\
		plnamespace=0&\
		format=json&\
		titles=${encodeURIComponent(title)}`;
	try {
		const response = await fetch(apiURL, { headers: HEADERS });
		return response;
	} catch (error) {
		console.log(`call to fetch failed: ${error.message}`);
		return new Response(
			JSON.stringify(
				{ error: error.message },
				{
					status: 502,
					headers: { 'Content-Type': 'application/json' },
				},
			),
		);
	}
}

export async function callAPIForCategories(title) {
	let apiURL =
		`https://en.wikipedia.org/w/api.php?` + `action=query&` + `prop=categories&` + `format=json&` + `titles=${encodeURIComponent(title)}`;
	try {
		const response = await fetch(apiURL, { headers: HEADERS });
		return response;
	} catch (error) {
		console.error(`failed to fetch categories for title: ${title}`);
		return new Response(
			JSON.stringify(
				{ error: error.message },
				{
					status: 502,
					headers: { 'Content-Type': 'application/json' },
				},
			),
		);
	}
}

async function delay(time_in_ms) {
	return new Promise((resolve) => setTimeout(resolve, time_in_ms));
}

export async function getLinks(title) {
	const response = await callAPI(title);
	const data = await response.json();
	const titles = extractLinks(data);
	return titles;
}

export async function getCategories(title) {
	const response = await callAPIForCategories(title);
	const data = await response.json();

	const pages = data.query.pages;
	const pageId = Object.keys(pages)[0];
	let categories = pages[pageId].categories;

	try {
		categories = categories.map((link) => link.title);
		return categories;
	} catch (error) {
		console.error(`Could not map categories to category names: ${error.message}`);
		return [];
	}
}

export function extractLinks(data) {
	try {
		const pages = data.query.pages;
		const pageId = Object.keys(pages)[0];
		const links = pages[pageId].links;
		const titles = links.map((link) => link.title);
		return titles;
	} catch (error) {
		console.error(`Could not map links to titles: ${error.message}`);
		return [];
	}
}

async function clearKV(env) {
	// KV list() method returns a max of 1000 keys.
	// do-while is used to iterate through pages.
	let cursor;
	while (true) {
		const batch = await env.VISITED_TITLES.list({ cursor });
		for (const key of batch.keys) {
			await env.VISITED_TITLES.delete(key.name);
		}
		if (batch.list_complete) {
			break;
		}
		cursor = batch.cursor;
	}
}

async function processTitles(titles, queue, env) {
	for (const title of titles) {
		const val = await env.VISITED_TITLES.get(title);
		if (val === null || val === undefined) {
			try {
				queue.push(title);
			} catch (error) {
				console.error(`failed to add ${title} to the queue: ${error.message}`);
			}
		} else {
			try {
				const newVal = parseInt(val) + 1;
				await env.VISITED_TITLES.put(title, newVal.toString());
			} catch (error) {
				console.error(`failed to update VISITED_TITLES value for ${title}: ${error.message}`);
			}
		}
	}
}

async function isSong(categories) {
	for (let category of categories) {
		if (category.toLowerCase().includes('song')) return true;
	}
	return false;
}

async function isAlbum(categories) {
	for (let category of categories) {
		if (category.toLowerCase().includes('album')) return true;
	}
	return false;
}
