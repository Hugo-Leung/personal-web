const searchPage = document.querySelector('[data-search-page]');

if (searchPage && searchPage.querySelector('[data-search-client]')) {
  const input = searchPage.querySelector('[data-search-client]');
  const resultsList = searchPage.querySelector('[data-search-results]');
  const status = searchPage.querySelector('[data-search-status]');
  const loadMoreButton = searchPage.querySelector('[data-search-load-more]');
  const pageSize = 10;
  let searchClientPromise;
  let latestSearch = 0;
  let nextOffset = 0;
  let totalResults = 0;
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

  function appendResults(results) {
    for (const result of results) {
      const hierarchy = Array.isArray(result.hierarchy) ? result.hierarchy : [];
      const hits = Array.isArray(result.hits) ? result.hits : [];
      const item = document.createElement('li');
      item.className = 'search-result';
      const card = document.createElement('div');
      card.className = 'search-result-card';

      const title = document.createElement('h4');
      const titleText = document.createElement('span');
      const pageLink = document.createElement('a');
      pageLink.href = result.url;
      const pageTitle = hierarchy[hierarchy.length - 1];
      titleText.textContent = pageTitle || hits[0]?.title || 'Search result';
      pageLink.append(titleText);
      title.append(pageLink);
      card.append(title);

      hits.slice(0, 2).forEach((hit) => appendMatch(card, hit));
      item.append(card);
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
  }

  async function runSearch() {
    const query = input.value.trim();
    const searchId = ++latestSearch;
    resultsList.replaceChildren();
    nextOffset = 0;
    totalResults = 0;
    loadMoreButton.hidden = true;
    loadMoreButton.disabled = false;

    if (!query) {
      status.textContent = 'Enter a search term to search the site.';
      return;
    }

    status.textContent = 'Searching…';

    try {
      const client = await getSearchClient();
      const { results, total } = await client.search(query, {
        limit: pageSize,
        groupByPage: true,
      });
      if (searchId !== latestSearch) return;

      if (results.length === 0) {
        status.textContent = 'No results found.';
        return;
      }

      appendResults(results);
      nextOffset = results.length;
      totalResults = total;
      loadMoreButton.hidden = nextOffset >= totalResults;
      status.textContent = `Showing ${results.length} of ${total} matching ${total === 1 ? 'page' : 'pages'}.`;
    } catch (error) {
      if (searchId !== latestSearch) return;
      console.error('Unable to search the site.', error);
      status.textContent = 'Search is temporarily unavailable.';
    }
  }

  async function loadMoreResults() {
    if (loadMoreButton.disabled || nextOffset >= totalResults) return;

    const searchId = latestSearch;
    const query = input.value.trim();
    loadMoreButton.disabled = true;

    try {
      const client = await getSearchClient();
      const { results, total } = await client.search(query, {
        limit: pageSize,
        offset: nextOffset,
        groupByPage: true,
      });
      if (searchId !== latestSearch) return;

      appendResults(results);
      nextOffset += results.length;
      totalResults = total;
      loadMoreButton.hidden = nextOffset >= totalResults;
      status.textContent = `Showing ${nextOffset} of ${totalResults} matching ${totalResults === 1 ? 'page' : 'pages'}.`;
    } catch (error) {
      if (searchId !== latestSearch) return;
      console.error('Unable to load more search results.', error);
      status.textContent = 'Unable to load more results. Please try again.';
    } finally {
      if (searchId === latestSearch) loadMoreButton.disabled = false;
    }
  }

  function updateSearchUrl() {
    const url = new URL(window.location.href);
    const query = input.value.trim();
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    window.history.replaceState(null, '', url);
  }

  input.closest('form').addEventListener('submit', (event) => {
    event.preventDefault();
    window.clearTimeout(searchTimer);
    window.clearTimeout(urlUpdateTimer);
    updateSearchUrl();
    runSearch();
  });
  loadMoreButton.addEventListener('click', loadMoreResults);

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
