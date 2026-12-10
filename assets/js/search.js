const searchPage = document.querySelector('[data-search-page]');

if (searchPage) {
  const input = searchPage.querySelector('[data-search-client]');
  const resultsList = searchPage.querySelector('[data-search-results]');
  const status = searchPage.querySelector('[data-search-status]');
  let searchClientPromise;
  let latestSearch = 0;
  let searchTimer;
  let urlUpdateTimer;

  function getSearchClient() {
    if (!searchClientPromise) {
      searchClientPromise = import(input.dataset.searchClient)
        .then(async ({ createSearch }) => {
          const client = createSearch();
          await client.init();
          return client;
        })
        .catch((error) => {
          // Allow a later interaction to retry if loading or initialization fails.
          searchClientPromise = undefined;
          throw error;
        });
    }
    return searchClientPromise;
  }

  function appendMatch(container, hit) {
    const match = document.createElement('p');
    match.className = 'search-result-match';

    if (hit.title) {
      const link = document.createElement('a');
      link.className = 'search-match-link';
      link.href = hit.url;
      link.textContent = hit.title;
      match.append(link);
    }

    if (hit.snippet) {
      const snippet = document.createElement('span');
      snippet.textContent = `${hit.title ? ' — ' : ''}${hit.snippet}`;
      match.append(snippet);
    }
    container.append(match);
  }

  async function runSearch() {
    const query = input.value.trim();
    const searchId = ++latestSearch;
    resultsList.replaceChildren();

    if (!query) {
      status.textContent = 'Enter a search term to search the site.';
      return;
    }

    status.textContent = 'Searching…';

    try {
      const client = await getSearchClient();
      const { results } = await client.search(query, { limit: 50, groupByPage: true });
      if (searchId !== latestSearch) return;

      if (results.length === 0) {
        status.textContent = 'No results found.';
        return;
      }

      for (const result of results) {
        const item = document.createElement('li');
        item.className = 'search-result';
        const publicationList = document.createElement('div');
        publicationList.className = 'publication-list';

        const card = document.createElement('div');
        card.className = 'publication-container';

        const title = document.createElement('h4');
        const titleText = document.createElement('span');
        const pageLink = document.createElement('a');
        pageLink.href = result.url;
        const pageTitle = result.hierarchy[result.hierarchy.length - 1];
        titleText.textContent = pageTitle || result.hits[0]?.title || 'Search result';
        pageLink.append(titleText);
        title.append(pageLink);
        card.append(title);

        result.hits.slice(0, 2).forEach((hit) => appendMatch(card, hit));
        publicationList.append(card);
        item.append(publicationList);
        resultsList.append(item);
      }

      if (typeof window.renderMathInElement === 'function') {
        window.renderMathInElement(resultsList, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
          ],
        });
      }

      status.textContent = `Showing ${results.length} matching ${results.length === 1 ? 'page' : 'pages'}.`;
    } catch (error) {
      if (searchId !== latestSearch) return;
      console.error('Unable to search the site.', error);
      status.textContent = 'Search is temporarily unavailable.';
    }
  }

  function updateSearchUrl() {
    const url = new URL(window.location.href);
    const query = input.value.trim();
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    window.history.replaceState(null, '', url);
  }

  input.value = new URLSearchParams(window.location.search).get('q') || '';
  input.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(runSearch, 150);
    window.clearTimeout(urlUpdateTimer);
    urlUpdateTimer = window.setTimeout(updateSearchUrl, 500);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;

    event.preventDefault();
    input.value = '';
    window.clearTimeout(searchTimer);
    runSearch();
    window.clearTimeout(urlUpdateTimer);
    urlUpdateTimer = window.setTimeout(updateSearchUrl, 500);
  });
  if (input.value.trim()) runSearch();
}
