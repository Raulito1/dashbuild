import pytest


# Configure pytest-asyncio to use asyncio as the default event loop backend
# for all async tests in this project.
def pytest_configure(config):
    config.addinivalue_line(
        "markers", "asyncio: mark test as async (pytest-asyncio)"
    )
