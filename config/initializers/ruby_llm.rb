# The agent window asks a language model for its next move through RubyLLM (see Agent).
# The keys are the owner's to supply, from the environment or the Rails credentials;
# changing the model to another provider's is all it takes to switch provider.
#
# On the owner's own machine (development) an Anthropic key they already have there is
# used when neither holds one, so that nothing has to be set to try the agent: see
# Agent::LocalKey for where it looks. The model picked in the desktop app's settings is
# asked there too, unless AMBIENT_LIVE_AGENT_MODEL names one.
RubyLLM.configure do |config|
  credentials = Rails.application.credentials

  config.anthropic_api_key = ENV["ANTHROPIC_API_KEY"].presence || credentials.dig(:anthropic, :api_key)
  config.openai_api_key = ENV["OPENAI_API_KEY"].presence || credentials.dig(:openai, :api_key)
  config.gemini_api_key = ENV["GEMINI_API_KEY"].presence || credentials.dig(:gemini, :api_key)

  # Another host speaking Anthropic's API: a gateway, or test/support/fake_anthropic.rb.
  config.anthropic_api_base = ENV["ANTHROPIC_API_BASE"]

  # Somebody is waiting on the answer: try a failed request once more, not three times.
  config.max_retries = 1
end

Rails.application.configure do
  config.x.agent.model = ENV["AMBIENT_LIVE_AGENT_MODEL"].presence || "claude-sonnet-5-5"

  # Only for a model whose provider neither RubyLLM's registry nor its name gives away.
  config.x.agent.provider = ENV["AMBIENT_LIVE_AGENT_PROVIDER"].presence

  if Rails.env.development?
    config.after_initialize do
      # A key found for Anthropic is not sent to another host named for its API.
      if ENV["ANTHROPIC_API_BASE"].blank? && RubyLLM.config.anthropic_api_key.blank? && (found = Agent::LocalKey.find)
        RubyLLM.config.anthropic_api_key = found.key
        Rails.logger.info "The agent uses the Anthropic API key in #{found.place}."
      end

      picked = Agent::LocalKey.model if ENV["AMBIENT_LIVE_AGENT_MODEL"].blank?
      if picked
        config.x.agent.model = picked
        Rails.logger.info "The agent asks #{picked}, the model picked in the desktop app's settings."
      end

      if ENV["AMBIENT_LIVE_AGENT_MODEL"].blank? && RubyLLM.config.anthropic_api_key.blank? && picked.blank?
        if RubyLLM.config.gemini_api_key.present?
          config.x.agent.model = "gemini-2.5-flash"
          Rails.logger.info "The agent uses GEMINI_API_KEY with #{config.x.agent.model}."
        elsif RubyLLM.config.openai_api_key.present?
          config.x.agent.model = "gpt-4o"
          Rails.logger.info "The agent uses OPENAI_API_KEY with #{config.x.agent.model}."
        end
      end
    end
  end
end
