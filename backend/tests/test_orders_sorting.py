"""Order search is literal text; the table sorts on the server; paging stays stable."""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def orders(**params):
    r = client.get("/orders", params={"page_size": 200, **params})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize("query", ["c(1", "[", "(", "\\", "*", "+x", ".*"])
def test_search_is_literal_text_never_a_regex(query):
    assert orders(search=query)["total"] == 0   # used to crash with HTTP 500, or ".*" matched everything


def test_search_still_finds_real_ids_and_is_case_insensitive():
    first = orders(page_size=1)["orders"][0]["order_id"]
    assert any(o["order_id"] == first for o in orders(search=first.upper())["orders"])


def test_search_length_is_capped():
    assert client.get("/orders", params={"search": "x" * 101}).status_code == 422


@pytest.mark.parametrize("column", ["revenue", "freight_cost", "delivery_days", "review_score"])
@pytest.mark.parametrize("direction", ["asc", "desc"])
def test_numeric_sorting_is_correct_in_both_directions_with_missing_values_last(column, direction):
    values = [o[column] for o in orders(sort_by=column, sort_dir=direction)["orders"]]
    present = [v for v in values if v is not None]
    assert present == sorted(present, reverse=(direction == "desc"))
    assert values[:len(present)] == present


def test_default_order_is_newest_first():
    dates = [o["order_date"] for o in orders()["orders"]]
    assert dates == sorted(dates, reverse=True)


def test_text_columns_sort():
    states = [o["customer_state"] for o in orders(sort_by="customer_state", sort_dir="asc")["orders"]]
    assert states == sorted(states)


def test_paging_through_a_sorted_list_never_repeats_or_drops_a_row():
    first_200 = orders(sort_by="revenue", sort_dir="desc")        # the API caps a page at 200 rows
    paged, page = [], 1
    while True:
        body = client.get("/orders", params={"page": page, "page_size": 7, "sort_by": "revenue", "sort_dir": "desc"}).json()
        paged += body["orders"]
        if page >= body["total_pages"]:
            break
        page += 1
    ids = [o["order_id"] for o in paged]
    assert len(ids) == len(set(ids)) == first_200["total"]
    assert ids[:len(first_200["orders"])] == [o["order_id"] for o in first_200["orders"]]


@pytest.mark.parametrize("params", [{"sort_by": "password"}, {"sort_by": "revenue; drop"}, {"sort_dir": "sideways"}])
def test_invalid_sort_requests_are_rejected(params):
    assert client.get("/orders", params=params).status_code == 422


def test_orders_expose_whether_they_were_late():
    rows = orders()["orders"]
    for o in rows:
        assert o["is_late"] in (True, False, None)
        if o["delivery_days"] is None:
            assert o["is_late"] is None
