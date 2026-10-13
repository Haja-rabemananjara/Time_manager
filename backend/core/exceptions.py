from rest_framework.views import exception_handler


def _extract_message(data):
    """
    Returns a readable string from the DRF error payload, regardless of its format (detail, list, or field errors).
    """
    if isinstance(data, dict):
        if "detail" in data:                 
            return _extract_message(data["detail"])
        for value in data.values():          
            return _extract_message(value)
        return "Error"
    if isinstance(data, (list, tuple)):
        return _extract_message(data[0]) if data else "Error"
    return str(data)


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return response                      
    response.data = {
        "error": {
            "code": getattr(exc, "default_code", "error"),
            "message": _extract_message(response.data),
        }
    }
    return response