import pytest


@pytest.fixture(autouse=True)
def isolated_user_data(tmp_path, monkeypatch):
    """Tests upload their own datasets and write report-sent timestamps. Point all
    of that at a throwaway temp folder so running the test suite can NEVER
    overwrite a dataset the user actually uploaded. (The built-in Olist data is
    read-only for tests and stays where it is.)"""
    from app import analytics, custom_data, reports
    monkeypatch.setattr(analytics, "CUSTOM_DIR", tmp_path / "processed_custom")
    monkeypatch.setattr(custom_data, "CUSTOM_DIR", tmp_path / "processed_custom")
    monkeypatch.setattr(analytics, "ACTIVE_DATASET_FILE", tmp_path / "active_dataset.txt")
    monkeypatch.setattr(reports, "LAST_SENT_FILE", tmp_path / "last_report_sent.txt")
