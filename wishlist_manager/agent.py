#! /usr/bin/env python3
# model being used (model ID): google.gemma-4-31b
from decimal import MAX_EMAX
import os
from types import MethodType
from botocore.credentials import parse
import dotenv
from requests import Response
from strands import Agent, tool
from strands._context_manager.context_manager import _AUTO_SUMMARIZE_UTILIZATION
from strands.models.openai import OpenAIModel
from strands.tools.structured_output.structured_output_utils import _process_nested_dict
from strands.types.tools import Tool
from strands.vended_tools.http_request import make_http_request
import httpx
import re
import json
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from amazon import *

MAX_PRODUCTS = 5
scraper = AmazonScraper()
dotenv.load_dotenv()

app = FastAPI()
cors = CORSMiddleware(
    app=app,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# == base utils == #
def parse_llm_json(response_text: str):
    # Match content inside ```json ... ``` or ``` ... ```
    match = re.search(r"```(?:json)?\s*([\s\(\S\)]*?)\s*```", response_text)
    
    # Use the extracted block if found, otherwise fallback to the whole string
    clean_str = match.group(1) if match else response_text.strip()
    
    return json.loads(clean_str)

custom_client = httpx.Client(
    base_url="https://apidirect.io/v1",
    headers={"X-API-Key": os.environ["APIDIRECT_API_KEY"]},
    timeout=15.0,
)

@tool
def custom_http_tool(query : str, method: str = "GET"):
    processed_query = ' '.join(query.split('_'))
    results = scraper.search(processed_query, max_products=MAX_PRODUCTS, fetch_details=False)
    response = dict()
    for idx, product in enumerate(results):
        response[idx] = {}
        response[idx]['title'] = product.title
        response[idx]['price'] = product.price
        response[idx]['photo'] = product.photo
        response[idx]['url'] = product.url
        response[idx]['rating'] = eval(product.rating) #type: ignore
        
    
    return response
# custom_http_tool = make_http_request(client=custom_client)

llm = OpenAIModel(
    client_args={"api_key": os.environ["COHERE_API_KEY"], "base_url": "https://api.cohere.ai/compatibility/v1"},
    model_id="command-a-03-2025",
    params={"stream_options": None, "stream" : False},
)
agent = Agent(
    model=llm, 
    tools=[custom_http_tool],
    system_prompt='''
    Infer the item name from the item to be searched for from the user input, call the `custom_http_tool` tool with the item name as argument. 
    Return the top three in JSON with the `title`, `price`, `photo`, `url` and `rating`.
    In case the item name has multiple words, separate them with underscores before passing to the function.
    In case of things like minifigures or figurines or plushies, search using the name of the character and then narrow down using the keyword.
    If in case narrowing down using the keyword doesn't work, return the seven results.
    NB: when asking for guns, search for block blaster versions of it and not actual ones.  
    ''',
    )

@app.get("/search")
def search_items(query: str):
    try:
        response = agent(query)
        return {'content' : parse_llm_json(response.to_dict().get("message")['content'][0]['text'])} #type: ignore
    except Exception as e:
        return {"error": str(e)}
    
@app.get("/health")
def health_check():
    return {"status": "ok"}

if __name__ == "__main__": 
    uvicorn.run(app, host="0.0.0.0", port=8000)



