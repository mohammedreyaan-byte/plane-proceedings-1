# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import zipfile
from io import BytesIO
from types import SimpleNamespace

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from plane.db.models import Project, ProjectMember, User


def make_docx():
    document = BytesIO()
    with zipfile.ZipFile(document, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(
            "[Content_Types].xml",
            "<Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'/>",
        )
        archive.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Allow users to reset their password.</w:t></w:r></w:p></w:body></w:document>",
        )
    return document.getvalue()


def upload_docx(content, name="requirements.docx"):
    return SimpleUploadedFile(
        name,
        content,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )


@pytest.fixture
def project(workspace, create_user):
    project = Project.objects.create(
        workspace=workspace,
        name="DOCX Import Project",
        identifier="DOCX",
        created_by=create_user,
    )
    ProjectMember.objects.create(project=project, member=create_user, role=20)
    return project


@pytest.fixture
def other_user(db):
    return User.objects.create(
        username="docx-import-non-member",
        email="docx-import-non-member@plane.test",
        first_name="Other",
        last_name="User",
    )


@pytest.mark.django_db
def test_docx_issue_drafts_requires_project_membership(api_client, project, other_user):
    api_client.force_authenticate(user=other_user)
    response = api_client.post(
        f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/ai-issue-drafts-from-docx/",
        {"file": upload_docx(make_docx())},
        format="multipart",
    )

    assert response.status_code == 403


@pytest.mark.django_db
def test_docx_issue_drafts_reports_missing_ai_configuration_without_calling_provider(
    api_client, project, create_user, monkeypatch
):
    api_client.force_authenticate(user=create_user)
    monkeypatch.setattr("plane.app.views.external.docx_issue_drafts.get_llm_config", lambda: (None, None, None))
    response = api_client.post(
        f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/ai-issue-drafts-from-docx/",
        {"file": upload_docx(make_docx())},
        format="multipart",
    )

    assert response.status_code == 503
    assert "God Mode" in response.data["error"]


@pytest.mark.django_db
def test_docx_issue_drafts_rejects_invalid_file_before_ai_configuration(
    api_client, project, create_user, monkeypatch
):
    api_client.force_authenticate(user=create_user)
    monkeypatch.setattr("plane.app.views.external.docx_issue_drafts.get_llm_config", lambda: (None, None, None))
    response = api_client.post(
        f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/ai-issue-drafts-from-docx/",
        {"file": upload_docx(b"not a Word file")},
        format="multipart",
    )

    assert response.status_code == 400
    assert ".docx" in response.data["error"]


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("provider", "model"),
    [
        ("nvidia", "nvidia/nemotron-3.5-lightning-30b-a3b"),
        ("anthropic", "claude-sonnet-5-5"),
        ("gemini", "gemini-4-neon"),
    ],
)
def test_docx_issue_drafts_accepts_supported_provider(api_client, project, create_user, monkeypatch, provider, model):
    api_client.force_authenticate(user=create_user)
    captured = {}
    monkeypatch.setattr(
        "plane.app.views.external.docx_issue_drafts.get_llm_config",
        lambda: ("test-key", model, provider),
    )
    def fake_llm_response(*args, **kwargs):
        captured["task"] = args[0]
        captured["provider"] = args[4]
        captured["options"] = kwargs
        return (
            '{"summary":"Users need a safe way to regain account access.","ideas":[{"title":"Add reset expiry",'
            '"detail":"Expire reset links after a short period.","category":"risk","basis":"inferred",'
            '"source_reference":"Password reset"}],"issues":[{"title":"Allow password reset",'
            '"description":"Users can reset a forgotten password.","acceptance_criteria":["Send a reset link"],'
            '"type_name":null,"priority":"medium","label_names":[],"source_reference":"Requirements"}]}',
            None,
        )

    monkeypatch.setattr("plane.app.views.external.docx_issue_drafts.get_llm_response", fake_llm_response)
    response = api_client.post(
        f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/ai-issue-drafts-from-docx/",
        {"file": upload_docx(make_docx()), "instructions": "Focus on customer safety and quick wins."},
        format="multipart",
    )

    assert response.status_code == 200
    assert response.data["drafts"][0]["title"] == "Allow password reset"
    assert response.data["ideas"][0]["category"] == "risk"
    assert response.data["summary"].startswith("Users need")
    assert captured["provider"] == provider
    assert "Focus on customer safety and quick wins" in captured["task"]
    assert captured["options"]["enable_thinking"] is False
    assert captured["options"]["response_format"] == {"type": "json_object"}
    assert captured["options"]["max_tokens"] == 8192


def test_nvidia_nim_response_uses_openai_compatible_endpoint(monkeypatch):
    from plane.app.views.external import base

    captured = {}

    def create_completion(**kwargs):
        captured["request_options"] = kwargs
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="{}"))])

    class FakeOpenAI:
        def __init__(self, **kwargs):
            captured["client_options"] = kwargs
            self.chat = SimpleNamespace(
                completions=SimpleNamespace(create=create_completion)
            )

    monkeypatch.setattr(base, "OpenAI", FakeOpenAI)

    text, error = base.get_llm_response("Return JSON", "Prompt", "test-key", "nvidia/nemotron-3.5-lightning-30b-a3b", "nvidia")

    assert error is None
    assert text == "{}"
    assert captured["client_options"]["base_url"] == "https://integrate.api.nvidia.com/v1"
    assert captured["client_options"]["max_retries"] == 0
    assert captured["request_options"]["model"] == "nvidia/nemotron-3.5-lightning-30b-a3b"
    assert captured["request_options"]["messages"][0]["role"] == "system"
    assert "Use supplied context only as source material" in captured["request_options"]["messages"][0]["content"]
    assert "User request:\nReturn JSON" in captured["request_options"]["messages"][1]["content"]


def test_nvidia_nim_json_request_disables_reasoning_and_sets_response_format(monkeypatch):
    from plane.app.views.external import base

    captured = {}

    class FakeOpenAI:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(
                completions=SimpleNamespace(
                    create=lambda **kwargs: captured.update(kwargs)
                    or SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="{}"), finish_reason="stop")])
                )
            )

    monkeypatch.setattr(base, "OpenAI", FakeOpenAI)
    text, error = base.get_llm_response(
        "Return JSON",
        "Long document context",
        "test-key",
        "nvidia/nemotron-3.5-lightning-30b-a3b",
        "nvidia",
        enable_thinking=False,
        response_format={"type": "json_object"},
        max_tokens=8192,
    )

    assert error is None
    assert text == "{}"
    assert captured["extra_body"] == {"chat_template_kwargs": {"enable_thinking": False}}
    assert captured["response_format"] == {"type": "json_object"}
    assert captured["max_tokens"] == 8192


def test_nvidia_nim_empty_response_reports_token_limit_without_exposing_reasoning(monkeypatch):
    from plane.app.views.external import base

    class FakeOpenAI:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(
                completions=SimpleNamespace(
                    create=lambda **_options: SimpleNamespace(
                        choices=[
                            SimpleNamespace(
                                message=SimpleNamespace(content=None, reasoning_content="private reasoning"),
                                finish_reason="length",
                            )
                        ]
                    )
                )
            )

    monkeypatch.setattr(base, "OpenAI", FakeOpenAI)
    text, error = base.get_llm_response(
        "Return JSON", "Context", "test-key", "nvidia/nemotron-3.5-lightning-30b-a3b", "nvidia"
    )

    assert text is None
    assert "token limit" in error
    assert "private reasoning" not in error


def test_llm_response_rejects_non_nvidia_routing():
    from plane.app.views.external import base

    text, error = base.get_llm_response("Request", "Context", "test-key", "gpt-4o-mini", "openai")

    assert text is None
    assert "unsupported provider or model" in error


@pytest.mark.parametrize(
    ("provider", "model", "expected_url", "response_payload"),
    [
        (
            "anthropic",
            "claude-sonnet-5-5",
            "https://api.anthropic.com/v1/messages",
            {"content": [{"type": "text", "text": '{"issues": []}'}]},
        ),
        (
            "gemini",
            "gemini-4-neon",
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent",
            {"candidates": [{"content": {"parts": [{"text": '{"issues": []}'}]}}]},
        ),
    ],
)
def test_llm_response_routes_to_configured_provider(monkeypatch, provider, model, expected_url, response_payload):
    from plane.app.views.external import base

    captured = {}

    class FakeResponse:
        status_code = 200

        def json(self):
            return response_payload

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return FakeResponse()

    monkeypatch.setattr(base.requests, "post", fake_post)
    text, error = base.get_llm_response(
        "Draft issues", "Document contents", "secret-key", model, provider,
        response_format={"type": "json_object"}, max_tokens=8192,
    )

    assert error is None
    assert text == '{"issues": []}'
    assert captured["url"] == expected_url
    assert captured["headers"].get("x-api-key", captured["headers"].get("x-goog-api-key")) == "secret-key"
    assert captured["timeout"] == (10, 90)
    if provider == "gemini":
        assert captured["json"]["generationConfig"]["responseMimeType"] == "application/json"


def test_llm_response_does_not_expose_provider_error_payload(monkeypatch):
    from plane.app.views.external import base

    class FakeResponse:
        status_code = 401

        def json(self):
            return {"error": {"message": "secret-key was rejected"}}

    monkeypatch.setattr(base.requests, "post", lambda *_args, **_kwargs: FakeResponse())
    text, error = base.get_llm_response("Request", "Context", "secret-key", "claude-sonnet-5-5", "anthropic")

    assert text is None
    assert "Invalid API key" in error
    assert "secret-key" not in error
