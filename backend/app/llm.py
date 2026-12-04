
"""MarketAI language model integration using Groq."""

import os

DEFAULT_MODEL = "openai/gpt-oss-120b"
TIMEOUT_SECONDS = 45.0


class LLMError(Exception):
    """A safe error message that can be displayed to the user."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def llm_status() -> dict:
    return {
        "configured": bool(os.environ.get("GROQ_API_KEY")),
        "provider": "groq",
        "model": os.environ.get("MARKETAI_LLM_MODEL") or DEFAULT_MODEL,
    }


def complete(
    system: str,
    messages: list[dict],
    max_tokens: int = 1500
) -> str:

    key = os.environ.get("GROQ_API_KEY")

    if not key:
        raise LLMError(
            "The AI isn't set up. Add GROQ_API_KEY to backend/.env "
            "and restart the server.",
            503
        )

    try:
        import groq
        from groq import Groq
    except ImportError:
        raise LLMError(
            "Groq SDK is missing. Run: pip install groq",
            503
        )

    model = os.environ.get("MARKETAI_LLM_MODEL") or DEFAULT_MODEL

    all_messages = [
        {"role": "system", "content": system}
    ] + messages

    try:
        with Groq(
            api_key=key,
            timeout=TIMEOUT_SECONDS,
            max_retries=1
        ) as client:

            response = client.chat.completions.create(
                model=model,
                messages=all_messages,
                max_completion_tokens=max_tokens,
                temperature=0.3,
                reasoning_effort="low"
            )

            text = (
                response.choices[0].message.content or ""
            ).strip()

    except groq.AuthenticationError:
        raise LLMError(
            "Groq rejected the API key. Check GROQ_API_KEY.",
            502
        )

    except groq.PermissionDeniedError:
        raise LLMError(
            "Your Groq account cannot access this model.",
            502
        )

    except groq.RateLimitError:
        raise LLMError(
            "Free API usage limit reached. Please try again later.",
            429
        )

    except groq.NotFoundError:
        raise LLMError(
            f"Model '{model}' was not found.",
            502
        )

    except groq.APIConnectionError:
        raise LLMError(
            "Could not connect to Groq. Check your internet connection.",
            502
        )

    except groq.APIStatusError as e:
        raise LLMError(
            f"Groq returned an API error ({e.status_code}).",
            502
        )

    if not text:
        raise LLMError(
            "The AI returned an empty response. Please try again.",
            502
        )

    return text
