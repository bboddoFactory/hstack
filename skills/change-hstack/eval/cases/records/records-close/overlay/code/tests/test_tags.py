from bs4 import BeautifulSoup


def save(client, path, content):
    response = client.post(f"/{path}/save", data={"content": content, "commit": "Save"})
    assert response.status_code == 302


def test_edit_and_show_tags(test_client):
    save(test_client, "Notebook", "---\ntags: [alpha, beta]\n---\n# Notebook\n")
    response = test_client.get("/Notebook")
    assert response.status_code == 200
    soup = BeautifulSoup(response.data, "html.parser")
    assert [a.text for a in soup.select('a[href^="/-/tags#"]')] == ["alpha", "beta"]


def test_tag_list_groups_pages(test_client):
    save(test_client, "First", "---\ntags: [alpha, beta]\n---\n# First\n")
    save(test_client, "Second", "---\ntags: [alpha]\n---\n# Second\n")
    soup = BeautifulSoup(test_client.get("/-/tags").data, "html.parser")
    assert {a.get("href") for a in soup.find(id="alpha").find_next_sibling("ul").find_all("a")} == {"/First", "/Second"}
    assert {a.get("href") for a in soup.find(id="beta").find_next_sibling("ul").find_all("a")} == {"/First"}


def test_page_without_frontmatter(test_client):
    save(test_client, "Plain", "# Plain\n\nA **normal** page.\n")
    response = test_client.get("/Plain")
    soup = BeautifulSoup(response.data, "html.parser")
    assert response.status_code == 200
    assert soup.select_one("article.page strong").text == "normal"
    assert not soup.select('a[href^="/-/tags#"]')
    assert not BeautifulSoup(test_client.get("/-/tags").data, "html.parser").select("h3[id]")
